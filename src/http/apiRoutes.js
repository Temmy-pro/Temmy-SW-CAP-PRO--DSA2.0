import { DomainError } from '../domain/errors.js';

function requireUserId(request) {
  const userId = request.headers['x-user-id'];
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw new DomainError('VALIDATION', 'The x-user-id header is required.');
  }
  return userId.trim();
}

function getSearchCriteria(url) {
  const criteria = {};
  for (const key of ['q', 'city', 'from', 'to']) {
    const value = url.searchParams.get(key);
    if (value !== null) {
      criteria[key] = value;
    }
  }

  const maxPriceCents = url.searchParams.get('maxPriceCents');
  if (maxPriceCents !== null) {
    if (maxPriceCents.trim().length === 0 || !Number.isSafeInteger(Number(maxPriceCents))) {
      throw new DomainError('VALIDATION', 'Maximum price must be a whole number of cents.');
    }
    criteria.maxPriceCents = Number(maxPriceCents);
  }

  const onlyAvailable = url.searchParams.get('onlyAvailable');
  if (onlyAvailable !== null) {
    if (onlyAvailable !== 'true' && onlyAvailable !== 'false') {
      throw new DomainError('VALIDATION', 'onlyAvailable must be true or false.');
    }
    criteria.onlyAvailable = onlyAvailable === 'true';
  }
  return criteria;
}

export function registerApiRoutes(router, { eventService, bookingService }) {
  router.add('POST', '/api/events', async ({ request, body }) => ({
    statusCode: 201,
    body: await eventService.createEvent(body, requireUserId(request)),
  }));

  router.add('POST', '/api/events/:id/tiers', async ({ request, params, body }) => ({
    statusCode: 201,
    body: await eventService.addTier(params.id, body, requireUserId(request)),
  }));

  router.add('POST', '/api/events/:id/publish', async ({ request, params }) => ({
    statusCode: 200,
    body: await eventService.publishEvent(params.id, requireUserId(request)),
  }));

  router.add('GET', '/api/events', async ({ url }) => ({
    statusCode: 200,
    body: { events: await eventService.listEvents(getSearchCriteria(url), url.searchParams.get('sortBy') ?? 'date') },
  }));

  router.add('POST', '/api/bookings', async ({ request, body }) => ({
    statusCode: 201,
    body: await bookingService.createBooking(body, requireUserId(request)),
  }));

  router.add('POST', '/api/bookings/:reference/pay', async ({ request, params, body }) => ({
    statusCode: 200,
    body: await bookingService.payBooking(params.reference, requireUserId(request), body ?? {}),
  }));

  router.add('POST', '/api/bookings/:reference/cancel', async ({ request, params }) => ({
    statusCode: 200,
    body: await bookingService.cancelBooking(params.reference, requireUserId(request)),
  }));

  return router;
}
