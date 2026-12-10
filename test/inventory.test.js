import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  listEventSummaries,
  publishEvent,
} from '../src/domain/inventory.js';

function makeEvent(store, date = '2026-12-05') {
  return createEvent(store, {
    title: 'Lagos Tech Meetup',
    city: 'Lagos',
    venue: 'Freedom Park',
    date,
  });
}

test('S02: creating a valid event saves a draft with an id hidden from the public list', () => {
  const store = createStore();
  const event = makeEvent(store);

  assert.ok(event.id);
  assert.equal(event.published, false);
  assert.equal(store.events.get(event.id), event);
  assert.deepEqual(listEventSummaries(store), []);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].id, event.id);
});

test('S02: missing title or city and an invalid date fail with VALIDATION without saving', () => {
  const store = createStore();
  const valid = { title: 'Event', city: 'Lagos', venue: 'Park', date: '2026-12-05' };

  for (const details of [
    { ...valid, title: '' },
    { ...valid, city: '' },
    { ...valid, date: '2026-02-30' },
  ]) {
    assert.throws(() => createEvent(store, details), { code: 'VALIDATION' });
  }
  assert.equal(store.events.size, 0);
});

test('S03: adding a tier saves its whole-cent price, capacity, and initial availability', () => {
  const store = createStore();
  const event = makeEvent(store);
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500000, capacity: 100 });

  assert.equal(event.tiers.get(tier.id), tier);
  assert.equal(tier.priceCents, 500000);
  assert.equal(tier.capacity, 100);
  assert.equal(tier.available, 100);
});

test('S03: fractional prices and capacities below one fail with VALIDATION', () => {
  const store = createStore();
  const event = makeEvent(store);

  for (const details of [
    { name: 'General', priceCents: 1.5, capacity: 2 },
    { name: 'General', priceCents: 100, capacity: 0 },
  ]) {
    assert.throws(() => addTier(store, event.id, details), { code: 'VALIDATION' });
  }
  assert.equal(event.tiers.size, 0);
});

test('S03: adding a tier to a missing event fails with NOT_FOUND', () => {
  assert.throws(
    () => addTier(createStore(), 'missing-event', { name: 'General', priceCents: 100, capacity: 1 }),
    { code: 'NOT_FOUND' },
  );
});

test('S04: publishing without ticket tiers fails with INVALID_STATE', () => {
  const store = createStore();
  const event = makeEvent(store);

  assert.throws(() => publishEvent(store, event.id), { code: 'INVALID_STATE' });
  assert.equal(event.published, false);
});

test('S04: publishing an event with tiers makes it visible in public summaries', () => {
  const store = createStore();
  const event = makeEvent(store);
  addTier(store, event.id, { name: 'General', priceCents: 100, capacity: 2 });

  assert.equal(publishEvent(store, event.id), event);
  assert.equal(event.published, true);
  assert.equal(listEventSummaries(store).length, 1);
});

test('S04: publishing a missing event fails with NOT_FOUND', () => {
  assert.throws(() => publishEvent(createStore(), 'missing-event'), { code: 'NOT_FOUND' });
});

test('inventory rejects invalid stores and summary options with VALIDATION', () => {
  assert.throws(() => listEventSummaries({}, {}), { code: 'VALIDATION' });
  assert.throws(() => listEventSummaries(createStore(), { publishedOnly: 'yes' }), { code: 'VALIDATION' });
});

test('a repeated booking cancellation fails with CONFLICT', () => {
  const store = createStore();
  const event = makeEvent(store);
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500, capacity: 1 });
  const booking = bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Ada',
    quantity: 1,
  });

  cancelBooking(store, booking.reference);
  assert.throws(() => cancelBooking(store, booking.reference), { code: 'CONFLICT' });
});

test('S06: booking two seats from a published event leaves one and creates a pending whole-cent booking', () => {
  const store = createStore();
  const event = makeEvent(store);
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500, capacity: 3 });
  publishEvent(store, event.id);

  const booking = bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Ada',
    quantity: 2,
  });

  assert.equal(booking.status, 'pending');
  assert.equal(booking.quantity, 2);
  assert.equal(booking.totalCents, 1000);
  assert.equal(tier.available, 1);
});

test('S06: booking more seats than available fails with SOLD_OUT without changing inventory', () => {
  const store = createStore();
  const event = makeEvent(store);
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500, capacity: 1 });
  publishEvent(store, event.id);

  assert.throws(
    () =>
      bookTickets(store, {
        eventId: event.id,
        tierId: tier.id,
        attendeeName: 'Ada',
        quantity: 2,
      }),
    { code: 'SOLD_OUT' },
  );
  assert.equal(tier.available, 1);
  assert.equal(store.bookingsByReference.size, 0);
});

test('S06: zero, negative, fractional, and over-limit booking quantities fail with VALIDATION', () => {
  const store = createStore();
  const event = makeEvent(store);
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500, capacity: 20 });

  for (const quantity of [0, -1, 1.5, 11]) {
    assert.throws(
      () => bookTickets(store, { eventId: event.id, tierId: tier.id, attendeeName: 'Ada', quantity }),
      { code: 'VALIDATION' },
    );
  }
  assert.equal(tier.available, 20);
});
