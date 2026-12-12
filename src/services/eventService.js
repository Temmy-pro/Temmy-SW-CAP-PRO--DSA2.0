import { parseISODate } from '../domain/dateUtils.js';
import { DomainError } from '../domain/errors.js';
import { searchEvents } from '../domain/eventSearch.js';
import { newId } from '../domain/ids.js';

const REPOSITORY_METHODS = [
  'createEvent',
  'getEventById',
  'listEvents',
  'saveEvent',
  'createTier',
  'getTierById',
  'listTiersByEventId',
];

function requireRepository(repository) {
  if (
    repository === null ||
    typeof repository !== 'object' ||
    REPOSITORY_METHODS.some((method) => typeof repository[method] !== 'function')
  ) {
    throw new TypeError('Event service requires a compatible repository.');
  }
}

function requireRecord(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', `${label} must be an object.`);
  }
}

function requireText(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DomainError('VALIDATION', `${label} must be a non-empty string.`);
  }
}

function requireUserId(userId) {
  requireText(userId, 'User id');
  return userId.trim();
}

function requireOrganizer(event, organizerId) {
  if (event.organizerId !== organizerId) {
    throw new DomainError('FORBIDDEN', 'Only the event organizer can change this event.');
  }
}

async function findEvent(repository, eventId) {
  requireText(eventId, 'Event id');
  const event = await repository.getEventById(eventId);
  if (event === undefined) {
    throw new DomainError('NOT_FOUND', `Event "${eventId}" was not found.`);
  }
  return event;
}

export function createEventService(repository) {
  requireRepository(repository);

  return {
    async createEvent(details, organizerId) {
      requireRecord(details, 'Event details');
      const { title, city, venue, date } = details;
      requireText(title, 'Event title');
      requireText(city, 'Event city');
      requireText(venue, 'Event venue');
      requireText(date, 'Event date');
      parseISODate(date.trim());

      const event = {
        id: newId(),
        title: title.trim(),
        city: city.trim(),
        venue: venue.trim(),
        date: date.trim(),
        organizerId: requireUserId(organizerId),
        published: false,
      };
      return repository.createEvent(event);
    },

    async addTier(eventId, details, organizerId) {
      requireRecord(details, 'Ticket tier details');
      const event = await findEvent(repository, eventId);
      requireOrganizer(event, requireUserId(organizerId));
      const { name, priceCents, capacity } = details;
      requireText(name, 'Tier name');
      if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
        throw new DomainError('VALIDATION', 'Tier price must be a non-negative whole number of cents.');
      }
      if (!Number.isSafeInteger(capacity) || capacity <= 0) {
        throw new DomainError('VALIDATION', 'Tier capacity must be a positive whole number.');
      }

      const tier = {
        id: newId(),
        eventId: event.id,
        name: name.trim(),
        priceCents,
        capacity,
        available: capacity,
      };
      return repository.createTier(tier);
    },

    async publishEvent(eventId, organizerId) {
      const event = await findEvent(repository, eventId);
      requireOrganizer(event, requireUserId(organizerId));
      const tiers = await repository.listTiersByEventId(event.id);
      if (tiers.length === 0) {
        throw new DomainError(
          'INVALID_STATE',
          'An event needs at least one ticket tier before it can be published.',
        );
      }

      event.published = true;
      await repository.saveEvent(event);
      return { ...event, tiers };
    },

    async listEvents(criteria = {}, sortBy = 'date') {
      const events = await repository.listEvents();
      const summaries = [];
      for (const event of events) {
        if (!event.published) {
          continue;
        }
        const tiers = await repository.listTiersByEventId(event.id);
        summaries.push({
          id: event.id,
          title: event.title,
          city: event.city,
          venue: event.venue,
          date: event.date,
          tiers: tiers.map(({ id, name, priceCents, capacity, available }) => ({
            id,
            name,
            priceCents,
            capacity,
            available,
          })),
        });
      }
      return searchEvents(summaries, criteria, sortBy);
    },
  };
}
