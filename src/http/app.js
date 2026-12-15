import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/http/app.js';
import { charge } from '../src/lib/mockPaymentGateway.js';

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

function jsonRequest(method, body, userId) {
  const headers = { 'content-type': 'application/json' };
  if (userId !== undefined) {
    headers['x-user-id'] = userId;
  }
  return {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

test('mock payment gateway succeeds or declines without receiving card details', async () => {
  assert.deepEqual(await charge({ amountCents: 500, decline: false }), { status: 'succeeded' });
  assert.deepEqual(await charge({ amountCents: 500, decline: true }), { status: 'declined' });
});

test('API creates, publishes, searches, books, and pays with ownership and decline rules', async () => {
  const charges = [];
  const paymentGateway = {
    async charge(request) {
      charges.push(request);
      return { status: request.decline ? 'declined' : 'succeeded' };
    },
  };

  await withServer(createApp({ paymentGateway }), async (baseUrl) => {
    const missingIdentity = await fetch(
      `${baseUrl}/api/events`,
      jsonRequest('POST', {
        title: 'Lagos Tech Meetup',
        city: 'Lagos',
        venue: 'Central Hall',
        date: '2026-12-05',
      }),
    );
    assert.equal(missingIdentity.status, 400);
    assert.deepEqual(await missingIdentity.json(), {
      error: { code: 'VALIDATION', message: 'The x-user-id header is required.' },
    });

    const createResponse = await fetch(
      `${baseUrl}/api/events`,
      jsonRequest(
        'POST',
        {
          title: 'Lagos Tech Meetup',
          city: 'Lagos',
          venue: 'Central Hall',
          date: '2026-12-05',
        },
        'organizer-1',
      ),
    );
    assert.equal(createResponse.status, 201);
    const event = await createResponse.json();
    assert.equal(event.published, false);

    const hiddenEvents = await fetch(`${baseUrl}/api/events`);
    assert.deepEqual(await hiddenEvents.json(), { events: [] });

    const wrongOrganizer = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      jsonRequest('POST', { name: 'General', priceCents: 5000, capacity: 3 }, 'organizer-2'),
    );
    assert.equal(wrongOrganizer.status, 403);
    assert.equal((await wrongOrganizer.json()).error.code, 'FORBIDDEN');

    const tierResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      jsonRequest('POST', { name: 'General', priceCents: 5000, capacity: 3 }, 'organizer-1'),
    );
    assert.equal(tierResponse.status, 201);
    const tier = await tierResponse.json();

    const publishResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      jsonRequest('POST', undefined, 'organizer-1'),
    );
    assert.equal(publishResponse.status, 200);
    assert.equal((await publishResponse.json()).published, true);

    const searchResponse = await fetch(
      `${baseUrl}/api/events?q=MEETUP&city=lagos&maxPriceCents=5000&onlyAvailable=true&sortBy=price`,
    );
    assert.equal(searchResponse.status, 200);
    assert.deepEqual((await searchResponse.json()).events.map(({ id }) => id), [event.id]);

    const bookingResponse = await fetch(
      `${baseUrl}/api/bookings`,
      jsonRequest('POST', { eventId: event.id, tierId: tier.id, quantity: 2 }, 'attendee-1'),
    );
    assert.equal(bookingResponse.status, 201);
    const booking = await bookingResponse.json();
    assert.equal(booking.status, 'pending');
    assert.equal(booking.totalCents, 10000);

    const soldOutResponse = await fetch(
      `${baseUrl}/api/bookings`,
      jsonRequest('POST', { eventId: event.id, tierId: tier.id, quantity: 2 }, 'attendee-2'),
    );
    assert.equal(soldOutResponse.status, 409);
    assert.equal((await soldOutResponse.json()).error.code, 'SOLD_OUT');

    const wrongAttendee = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      jsonRequest('POST', { decline: false }, 'attendee-2'),
    );
    assert.equal(wrongAttendee.status, 403);
    assert.equal(charges.length, 0);

    const declinedResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      jsonRequest('POST', { decline: true }, 'attendee-1'),
    );
    assert.equal(declinedResponse.status, 402);
    assert.equal((await declinedResponse.json()).error.code, 'PAYMENT_DECLINED');

    const paidResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      jsonRequest('POST', { decline: false }, 'attendee-1'),
    );
    assert.equal(paidResponse.status, 200);
    assert.equal((await paidResponse.json()).status, 'paid');
    assert.deepEqual(charges, [
      { amountCents: 10000, decline: true },
      { amountCents: 10000, decline: false },
    ]);

    const repeatedPayment = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/pay`,
      jsonRequest('POST', { decline: false }, 'attendee-1'),
    );
    assert.equal(repeatedPayment.status, 409);
    assert.equal((await repeatedPayment.json()).error.code, 'INVALID_TRANSITION');
    assert.equal(charges.length, 2);

    const paidCancellation = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      jsonRequest('POST', undefined, 'attendee-1'),
    );
    assert.equal(paidCancellation.status, 409);
    assert.equal((await paidCancellation.json()).error.code, 'INVALID_TRANSITION');

    const inventoryAfterPaidCancellation = await fetch(`${baseUrl}/api/events`);
    const eventsAfterPaidCancellation = await inventoryAfterPaidCancellation.json();
    assert.equal(eventsAfterPaidCancellation.events[0].tiers[0].available, 1);
  });
});

test('API validates events, requires tiers to publish, and cancels unpaid bookings', async () => {
  await withServer(createApp(), async (baseUrl) => {
    const missingTitle = await fetch(
      `${baseUrl}/api/events`,
      jsonRequest(
        'POST',
        { title: '   ', city: 'Lagos', venue: 'Hall', date: '2026-12-05' },
        'organizer-1',
      ),
    );
    assert.equal(missingTitle.status, 400);
    assert.deepEqual(await missingTitle.json(), {
      error: { code: 'VALIDATION', message: 'Event title must be a non-empty string.' },
    });

    const invalidEvent = await fetch(
      `${baseUrl}/api/events`,
      jsonRequest(
        'POST',
        { title: 'Invalid Date', city: 'Lagos', venue: 'Hall', date: '2026-02-30' },
        'organizer-1',
      ),
    );
    assert.equal(invalidEvent.status, 400);
    assert.equal((await invalidEvent.json()).error.code, 'VALIDATION');

    const createResponse = await fetch(
      `${baseUrl}/api/events`,
      jsonRequest(
        'POST',
        { title: 'Food Fair', city: 'Lagos', venue: 'Park', date: '2026-12-05' },
        'organizer-1',
      ),
    );
    const event = await createResponse.json();

    const missingTierName = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      jsonRequest('POST', { name: '   ', priceCents: 2500, capacity: 1 }, 'organizer-1'),
    );
    assert.equal(missingTierName.status, 400);
    assert.deepEqual(await missingTierName.json(), {
      error: { code: 'VALIDATION', message: 'Tier name must be a non-empty string.' },
    });

    const publishWithoutTiers = await fetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      jsonRequest('POST', undefined, 'organizer-1'),
    );
    assert.equal(publishWithoutTiers.status, 409);
    assert.equal((await publishWithoutTiers.json()).error.code, 'INVALID_STATE');

    const tierResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      jsonRequest('POST', { name: 'General', priceCents: 2500, capacity: 1 }, 'organizer-1'),
    );
    const tier = await tierResponse.json();
    await fetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      jsonRequest('POST', undefined, 'organizer-1'),
    );

    const bookingResponse = await fetch(
      `${baseUrl}/api/bookings`,
      jsonRequest('POST', { eventId: event.id, tierId: tier.id, quantity: 1 }, 'attendee-1'),
    );
    const booking = await bookingResponse.json();

    const cancelledResponse = await fetch(
      `${baseUrl}/api/bookings/${booking.reference}/cancel`,
      jsonRequest('POST', undefined, 'attendee-1'),
    );
    assert.equal(cancelledResponse.status, 200);
    assert.equal((await cancelledResponse.json()).status, 'cancelled');

    const availableEvents = await fetch(`${baseUrl}/api/events?onlyAvailable=true`);
    const result = await availableEvents.json();
    assert.equal(result.events[0].tiers[0].available, 1);
  });
});
