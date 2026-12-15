import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBookingService } from '../services/bookingService.js';
import { createEventService } from '../services/eventService.js';
import { DomainError } from '../domain/errors.js';
import { MemoryRepository } from '../repositories/memory.js';
import { mockPaymentGateway } from '../lib/mockPaymentGateway.js';
import { registerApiRoutes } from './apiRoutes.js';
import { Router } from './router.js';

const DEFAULT_PUBLIC_DIRECTORY = fileURLToPath(new URL('../../Public/', import.meta.url));
const HTTP_STATUS_BY_ERROR = {
  VALIDATION: 400,
  INVALID_JSON: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  SOLD_OUT: 409,
  CONFLICT: 409,
  INVALID_STATE: 409,
  INVALID_TRANSITION: 409,
  PAYMENT_DECLINED: 402,
};
const CONTENT_TYPE_BY_EXTENSION = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function sendJson(response, statusCode, body) {
  const content = JSON.stringify(body);
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(content),
  });
  response.end(content);
}

async function readJsonBody(request) {
  if (
    request.method === 'GET' ||
    request.method === 'HEAD' ||
    (request.headers['content-length'] === undefined &&
      request.headers['transfer-encoding'] === undefined)
  ) {
    return undefined;
  }

  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const content = Buffer.concat(chunks).toString('utf8');
  if (content.length === 0) {
    return undefined;
  }

  try {
    return JSON.parse(content);
  } catch {
    throw new DomainError('INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

function isWithinDirectory(directory, target) {
  const relativePath = path.relative(directory, target);
  return (
    relativePath === '' ||
    (relativePath !== '..' &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

async function findPublicFile(publicDirectory, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }

  const root = path.resolve(publicDirectory);
  const candidate = path.resolve(root, `.${decodedPath}`);
  if (!isWithinDirectory(root, candidate)) {
    return undefined;
  }

  let realRoot;
  try {
    realRoot = await realpath(root);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }

  let realFile;
  try {
    realFile = await realpath(candidate);
    if (!isWithinDirectory(realRoot, realFile)) {
      return undefined;
    }

    if ((await stat(realFile)).isDirectory()) {
      realFile = await realpath(path.join(realFile, 'index.html'));
    }
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }

  if (!isWithinDirectory(realRoot, realFile)) {
    return undefined;
  }

  try {
    return (await stat(realFile)).isFile() ? realFile : undefined;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }
}

async function serveStaticFile(request, response, url, publicDirectory) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return false;
  }

  const pathname =
    url.pathname === '/docs' || url.pathname === '/docs/' ? '/api-docs.html' : url.pathname;
  const filePath = await findPublicFile(publicDirectory, pathname);
  if (filePath === undefined) {
    return false;
  }

  const content = await readFile(filePath);
  response.writeHead(200, {
    'content-type':
      CONTENT_TYPE_BY_EXTENSION[path.extname(filePath).toLowerCase()] ??
      'application/octet-stream',
    'content-length': content.length,
  });
  response.end(request.method === 'HEAD' ? undefined : content);
  return true;
}

export function createApp({
  paymentGateway = mockPaymentGateway,
  publicDirectory = DEFAULT_PUBLIC_DIRECTORY,
  repository = new MemoryRepository(),
  router,
} = {}) {
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, paymentGateway);
  const apiRouter = router ?? registerApiRoutes(new Router(), { eventService, bookingService });

  if (typeof apiRouter.match !== 'function') {
    throw new TypeError('App router must provide a match method.');
  }

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const body = await readJsonBody(request);

      if (request.method === 'GET' && url.pathname === '/health') {
        sendJson(response, 200, { status: 'ok' });
        return;
      }

      const match = apiRouter.match(request.method, url.pathname);
      if (match !== undefined) {
        const result = await match.handler({ request, body, params: match.params, url });
        sendJson(response, result.statusCode, result.body);
        return;
      }

      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        sendJson(response, 404, {
          error: { code: 'NOT_FOUND', message: 'API route not found.' },
        });
        return;
      }

      if (await serveStaticFile(request, response, url, publicDirectory)) {
        return;
      }

      sendJson(response, 404, {
        error: { code: 'NOT_FOUND', message: 'Resource not found.' },
      });
    } catch (error) {
      if (error instanceof DomainError) {
        sendJson(response, HTTP_STATUS_BY_ERROR[error.code] ?? 400, {
          error: { code: error.code, message: error.message },
        });
        return;
      }

      console.error(error);
      sendJson(response, 500, {
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error.' },
      });
    }
  });
}
