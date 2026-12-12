import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../src/http/router.js';

test('router matches method and path parameters, excluding the query string', () => {
  const handler = () => ({ statusCode: 200, body: {} });
  const router = new Router().add('GET', '/events/:eventId/bookings/:reference', handler);

  assert.deepEqual(router.match('GET', '/events/event-1/bookings/ABCD-2345?view=full'), {
    handler,
    params: { eventId: 'event-1', reference: 'ABCD-2345' },
  });
  assert.equal(router.match('POST', '/events/event-1/bookings/ABCD-2345'), undefined);
  assert.equal(router.match('GET', '/events/event-1'), undefined);
});

test('router decodes path parameters and matches a root route', () => {
  const handler = () => ({ statusCode: 200, body: {} });
  const router = new Router().add('GET', '/users/:name', handler).add('GET', '/', handler);

  assert.deepEqual(router.match('GET', '/users/Ada%20Lovelace').params, { name: 'Ada Lovelace' });
  assert.deepEqual(router.match('GET', '/').params, {});
});
