import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../domain/errors.js';
import { mockPaymentGateway } from '../lib/mockPaymentGateway.js';
import { MemoryRepository } from '../repositories/memory.js';
import { createBookingService } from '../services/bookingService.js';
import { createEventService } from '../services/eventService.js';
import { registerApiRoutes } from './apiRoutes.js';
import { Router } from './router.js';

const DEFAULT_PUBLIC_DIRECTORY = resolve(
  fileURLToPath(new URL('../../public/', import.meta.url)),
);

const CONTENT_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

class HttpError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isWithinDirectory(directory, filePath) {
  const relativePath = relative(directory, filePath);
  return (
    relativePath === '' ||
    (relativePath !== '..' &&
      !relativePath.startsWith(`..${sep}`) &&
      !relativePath.startsWith(`../`) &&
      !relativePath.startsWith(`..\\`) &&
      !isAbsolute(relativePath))
  );
}

function errorStatus(error) {
  if (error instanceof HttpError) {
    return error.statusCode;
  }
  if (error.code === 'NOT_FOUND') {
    return 404;
  }
  if (error.code === 'FORBIDDEN') {
    return 403;
  }
  if (['VALIDATION', 'INVALID_JSON'].includes(error.code)) {
    return 400;
  }
  if (error.code === 'PAYMENT_DECLINED') {
    return 402;
  }
  if (['CONFLICT', 'INVALID_STATE', 'INVALID_TRANSITION', 'SOLD_OUT'].includes(error.code)) {
    return 409;
  }
  return 500;
}

function sendJson(response, statusCode, body) {
  const content = JSON.stringify(body);
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(content),
  });
  response.end(content);
}

function sendError(response, error) {
  if (response.headersSent) {
    response.destroy();
    return;
  }

  if (error instanceof HttpError || error instanceof DomainError) {
    sendJson(response, errorStatus(error), {
      error: { code: error.code, message: error.message },
    });
    return;
  }

  if (error instanceof URIError) {
    sendJson(response, 400, {
      error: { code: 'INVALID_PATH', message: 'Request path contains invalid encoding.' },
    });
    return;
  }

  console.error(error);
  sendJson(response, 500, {
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error.' },
  });
}

async function parseJsonBody(request) {
  const contentType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return undefined;
  }

  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) {
    return undefined;
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

async function readStaticFile(publicDirectory, requestPath) {
  let realPublicDirectory;
  try {
    realPublicDirectory = await realpath(publicDirectory);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    throw new HttpError(400, 'INVALID_PATH', 'Request path contains invalid encoding.');
  }

  const relativeRequestPath =
    decodedPath === '/'
      ? 'index.html'
      : decodedPath === '/docs' || decodedPath === '/docs/'
        ? 'api-docs.html'
        : decodedPath.slice(1);
  const candidate = resolve(realPublicDirectory, relativeRequestPath);
  if (!isWithinDirectory(realPublicDirectory, candidate)) {
    return undefined;
  }

  let realFilePath;
  try {
    realFilePath = await realpath(candidate);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }
  if (!isWithinDirectory(realPublicDirectory, realFilePath)) {
    return undefined;
  }

  const fileStats = await stat(realFilePath);
  if (!fileStats.isFile()) {
    return undefined;
  }

  return {
    content: await readFile(realFilePath),
    contentType: CONTENT_TYPES.get(extname(realFilePath).toLowerCase()) ?? 'application/octet-stream',
  };
}

export function createApp({
  publicDirectory = DEFAULT_PUBLIC_DIRECTORY,
  router = new Router(),
  repository = new MemoryRepository(),
  paymentGateway = mockPaymentGateway,
} = {}) {
  if (!(router instanceof Router)) {
    throw new TypeError('The HTTP app requires a Router instance.');
  }

  registerApiRoutes(router, {
    eventService: createEventService(repository),
    bookingService: createBookingService(repository, paymentGateway),
  });
  router.add('GET', '/health', () => ({
    statusCode: 200,
    body: { status: 'ok' },
  }));

  return createServer(async (request, response) => {
    try {
      let requestUrl;
      try {
        requestUrl = new URL(request.url, 'http://localhost');
      } catch {
        throw new HttpError(400, 'INVALID_PATH', 'Request path is invalid.');
      }

      const body = await parseJsonBody(request);
      const match = router.match(request.method, requestUrl.pathname);
      if (match !== undefined) {
        const result = await match.handler({
          request,
          params: match.params,
          body,
          url: requestUrl,
        });
        if (result === null || typeof result !== 'object' || !('body' in result)) {
          throw new TypeError('Route handlers must return a response body.');
        }
        sendJson(response, result.statusCode ?? 200, result.body);
        return;
      }

      if (requestUrl.pathname === '/api' || requestUrl.pathname.startsWith('/api/')) {
        throw new HttpError(404, 'NOT_FOUND', 'API route not found.');
      }

      if (request.method === 'GET') {
        const file = await readStaticFile(publicDirectory, requestUrl.pathname);
        if (file !== undefined) {
          response.writeHead(200, {
            'Content-Type': file.contentType,
            'Content-Length': file.content.length,
          });
          response.end(file.content);
          return;
        }
      }

      throw new HttpError(404, 'NOT_FOUND', 'Resource not found.');
    } catch (error) {
      sendError(response, error);
    }
  });
}
