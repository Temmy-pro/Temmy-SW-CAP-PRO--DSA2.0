import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/http/app.js';
import { Router } from '../src/http/router.js';

async function withServer(server, callback) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('GET /health responds with the health JSON over HTTP', async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  });
});

test('unknown API routes and malformed JSON use the standard error shape', async () => {
  await withServer(createApp(), async (baseUrl) => {
    const missingResponse = await fetch(`${baseUrl}/api/unknown`);
    assert.equal(missingResponse.status, 404);
    assert.deepEqual(await missingResponse.json(), {
      error: { code: 'NOT_FOUND', message: 'API route not found.' },
    });

    const badJsonResponse = await fetch(`${baseUrl}/api/unknown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });
    assert.equal(badJsonResponse.status, 400);
    assert.deepEqual(await badJsonResponse.json(), {
      error: { code: 'INVALID_JSON', message: 'Request body must contain valid JSON.' },
    });
  });
});

test('unexpected errors return a generic message without a stack trace', async () => {
  const router = new Router().add('GET', '/api/failure', () => {
    throw new Error('private failure details');
  });
  const loggedErrors = [];
  const originalConsoleError = console.error;
  console.error = (error) => loggedErrors.push(error);

  try {
    await withServer(createApp({ router }), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/failure`);
      const body = await response.text();

      assert.equal(response.status, 500);
      assert.deepEqual(JSON.parse(body), {
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error.' },
      });
      assert.doesNotMatch(body, /private failure details|Error:|at /);
    });
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(loggedErrors.length, 1);
  assert.equal(loggedErrors[0].message, 'private failure details');
});

test('static files are served from the public directory without allowing traversal', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ticketing-http-'));
  const publicDirectory = join(directory, 'public');
  await mkdir(publicDirectory);
  await writeFile(join(publicDirectory, 'index.html'), '<h1>Tickets</h1>');
  await writeFile(join(publicDirectory, 'api-docs.html'), '<h1>API docs</h1>');
  await writeFile(join(publicDirectory, 'openapi.json'), '{"openapi":"3.1.0"}');
  await writeFile(join(directory, 'secret.txt'), 'not public');

  try {
    await withServer(createApp({ publicDirectory }), async (baseUrl) => {
      const pageResponse = await fetch(`${baseUrl}/`);
      assert.equal(pageResponse.status, 200);
      assert.equal(await pageResponse.text(), '<h1>Tickets</h1>');

      const docsResponse = await fetch(`${baseUrl}/docs`);
      assert.equal(docsResponse.status, 200);
      assert.equal(await docsResponse.text(), '<h1>API docs</h1>');

      const docsSlashResponse = await fetch(`${baseUrl}/docs/`);
      assert.equal(docsSlashResponse.status, 200);
      assert.equal(await docsSlashResponse.text(), '<h1>API docs</h1>');

      const openApiResponse = await fetch(`${baseUrl}/openapi.json`);
      assert.equal(openApiResponse.status, 200);
      assert.deepEqual(await openApiResponse.json(), { openapi: '3.1.0' });

      const traversalResponse = await fetch(`${baseUrl}/..%2fsecret.txt`);
      assert.equal(traversalResponse.status, 404);
      assert.deepEqual(await traversalResponse.json(), {
        error: { code: 'NOT_FOUND', message: 'Resource not found.' },
      });
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
