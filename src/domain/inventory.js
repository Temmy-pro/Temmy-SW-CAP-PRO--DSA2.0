import { DomainError } from './errors.js';
import { newId, newReference } from './ids.js';
import { Queue } from './waitlistQueue.js';
import { parseISODate } from './dateUtils.js';

function requireStore(store) {
  if (
    store === null ||
    typeof store !== 'object' ||
    !(store.events instanceof Map) ||
    !(store.bookingsByReference instanceof Map) ||
    !(store.waitlistsByTierId instanceof Map)
  ) {
    throw new DomainError('VALIDATION', 'A valid inventory store is required.');
  }
}

function requireText(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DomainError('VALIDATION', `${label} must be a non-empty string.`);
  }
}

function requireRecord(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', `${label} must be an object.`);
  }
}

function requirePositiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new DomainError('VALIDATION', `${label} must be a positive whole number.`);
  }
}

function getEvent(store, eventId) {
  requireText(eventId, 'Event id');
  const event = store.events.get(eventId);

  if (event === undefined) {
    throw new DomainError('NOT_FOUND', `Event "${eventId}" was not found.`);
  }

  return event;
}

function getTier(event, tierId) {
  requireText(tierId, 'Tier id');
  const tier = event.tiers.get(tierId);

  if (tier === undefined) {
    throw new DomainError('NOT_FOUND', `Ticket tier "${tierId}" was not found.`);
  }

  return tier;
}

export function createStore() {
  return {
    events: new Map(),
    bookingsByReference: new Map(),
    waitlistsByTierId: new Map(),
  };
}

export function createEvent(store, details = {}) {
  requireStore(store);
  requireRecord(details, 'Event details');
  const { title, city, venue, date } = details;
  requireText(title, 'Event title');
  requireText(city, 'Event city');
  requireText(venue, 'Event venue');
  requireText(date, 'Event date');
  parseISODate(date.trim());

  const id = newId();
  const event = {
    id,
    title: title.trim(),
    city: city.trim(),
    venue: venue.trim(),
    date: date.trim(),
    tiers: new Map(),
    published: false,
  };

  if (store.events.has(id)) {
    throw new DomainError('CONFLICT', 'Could not create a unique event id.');
  }

  store.events.set(id, event);
  return event;
}

export function publishEvent(store, eventId) {
  requireStore(store);
  const event = getEvent(store, eventId);

  if (event.tiers.size === 0) {
    throw new DomainError('INVALID_STATE', 'An event needs at least one ticket tier before it can be published.');
  }

  event.published = true;
  return event;
}

export function listEventSummaries(store, options = {}) {
  requireStore(store);
  requireRecord(options, 'Event summary options');
  const { publishedOnly = true } = options;
  if (typeof publishedOnly !== 'boolean') {
    throw new DomainError('VALIDATION', 'publishedOnly must be a boolean.');
  }

  const summaries = [];
  for (const event of store.events.values()) {
    if (publishedOnly && event.published !== true) {
      continue;
    }

    summaries.push({
      id: event.id,
      title: event.title,
      city: event.city,
      venue: event.venue,
      date: event.date,
      tiers: Array.from(event.tiers.values(), (tier) => ({
        id: tier.id,
        name: tier.name,
        priceCents: tier.priceCents,
        capacity: tier.capacity,
        available: tier.available,
      })),
    });
  }

  return summaries;
}

export function addTier(store, eventId, details = {}) {
  requireStore(store);
  const event = getEvent(store, eventId);
  requireRecord(details, 'Ticket tier details');
  const { name, priceCents, capacity } = details;
  requireText(name, 'Tier name');
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new DomainError('VALIDATION', 'Tier price must be a non-negative whole number of cents.');
  }
  requirePositiveInteger(capacity, 'Tier capacity');

  const id = newId();
  const tier = {
    id,
    name: name.trim(),
    priceCents,
    capacity,
    available: capacity,
  };

  if (event.tiers.has(id)) {
    throw new DomainError('CONFLICT', 'Could not create a unique ticket tier id.');
  }

  event.tiers.set(id, tier);
  return tier;
}

export function bookTickets(store, details = {}) {
  requireStore(store);
  requireRecord(details, 'Booking details');
  const { eventId, tierId, attendeeName, quantity } = details;
  const event = getEvent(store, eventId);
  const tier = getTier(event, tierId);
  requireText(attendeeName, 'Attendee name');

  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new DomainError('VALIDATION', 'A booking must be for 1 to 10 tickets.');
  }

  if (tier.available < quantity) {
    throw new DomainError('SOLD_OUT', `Only ${tier.available} ticket(s) remain in this tier.`);
  }

  const totalCents = tier.priceCents * quantity;
  if (!Number.isSafeInteger(totalCents)) {
    throw new DomainError('VALIDATION', 'Booking total must be a safe whole number of cents.');
  }

  const id = newId();
  const reference = newReference();
  if (store.bookingsByReference.has(reference)) {
    throw new DomainError('CONFLICT', 'Could not create a unique booking reference.');
  }

  const booking = {
    id,
    reference,
    eventId: event.id,
    tierId: tier.id,
    attendeeName: attendeeName.trim(),
    quantity,
    totalCents,
    status: 'pending',
  };

  tier.available -= quantity;
  store.bookingsByReference.set(reference, booking);
  return booking;
}

export function cancelBooking(store, reference) {
  requireStore(store);
  requireText(reference, 'Booking reference');

  const booking = store.bookingsByReference.get(reference);
  if (booking === undefined) {
    throw new DomainError('NOT_FOUND', `Booking "${reference}" was not found.`);
  }
  if (booking.status === 'cancelled') {
    throw new DomainError('CONFLICT', `Booking "${reference}" has already been cancelled.`);
  }

  const event = getEvent(store, booking.eventId);
  const tier = getTier(event, booking.tierId);

  booking.status = 'cancelled';
  tier.available += booking.quantity;
  return booking;
}

export function findBookingByReference(store, reference) {
  requireStore(store);
  requireText(reference, 'Booking reference');
  return store.bookingsByReference.get(reference);
}

export function joinWaitlist(store, details = {}) {
  requireStore(store);
  requireRecord(details, 'Waitlist details');
  const { eventId, tierId, attendeeName } = details;
  const event = getEvent(store, eventId);
  const tier = getTier(event, tierId);
  requireText(attendeeName, 'Attendee name');

  if (tier.available > 0) {
    throw new DomainError('CONFLICT', 'You can only join a waitlist for a sold-out tier.');
  }

  let queue = store.waitlistsByTierId.get(tier.id);
  if (queue === undefined) {
    queue = new Queue();
    store.waitlistsByTierId.set(tier.id, queue);
  }

  const entry = {
    id: newId(),
    eventId: event.id,
    tierId: tier.id,
    attendeeName: attendeeName.trim(),
  };
  queue.enqueue(entry);
  return entry;
}
