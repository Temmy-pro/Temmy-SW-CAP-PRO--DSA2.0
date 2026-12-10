import { DomainError } from './errors.js';
import { parseISODate } from './dateUtils.js';
import { mergeSort } from './sorting.js';

function requireSummaries(summaries) {
  if (!Array.isArray(summaries)) {
    throw new DomainError('VALIDATION', 'Event summaries must be an array.');
  }
}

function getCheapestPrice(event) {
  if (!Array.isArray(event.tiers) || event.tiers.length === 0) {
    return undefined;
  }

  let cheapest;
  for (const tier of event.tiers) {
    if (!Number.isSafeInteger(tier.priceCents) || tier.priceCents < 0) {
      throw new DomainError('VALIDATION', 'Tier price must be a non-negative whole number of cents.');
    }
    if (cheapest === undefined || tier.priceCents < cheapest) {
      cheapest = tier.priceCents;
    }
  }
  return cheapest;
}

function getAvailableSeats(event) {
  if (!Array.isArray(event.tiers)) {
    return 0;
  }
  return event.tiers.reduce((total, tier) => total + (Number.isFinite(tier.available) ? tier.available : 0), 0);
}

function compareTitleAndId(first, second) {
  const titleOrder = String(first.title).localeCompare(String(second.title));
  return titleOrder || String(first.id).localeCompare(String(second.id));
}

export function filterEvents(summaries, criteria = {}) {
  requireSummaries(summaries);
  if (criteria === null || typeof criteria !== 'object' || Array.isArray(criteria)) {
    throw new DomainError('VALIDATION', 'Search criteria must be an object.');
  }

  const { q, city, from, to, maxPriceCents, onlyAvailable } = criteria;
  if (q !== undefined && typeof q !== 'string') {
    throw new DomainError('VALIDATION', 'Search text must be a string.');
  }
  if (city !== undefined && typeof city !== 'string') {
    throw new DomainError('VALIDATION', 'City must be a string.');
  }
  if (maxPriceCents !== undefined && !Number.isSafeInteger(maxPriceCents)) {
    throw new DomainError('VALIDATION', 'Maximum price must be a whole number of cents.');
  }
  if (onlyAvailable !== undefined && typeof onlyAvailable !== 'boolean') {
    throw new DomainError('VALIDATION', 'onlyAvailable must be a boolean.');
  }

  const lowerBound = from === undefined ? undefined : parseISODate(from).timestamp;
  const upperDate = to === undefined ? undefined : parseISODate(to);
  const upperBound =
    upperDate === undefined
      ? undefined
      : upperDate.dateOnly
        ? Date.parse(`${to}T23:59:59.999Z`)
        : upperDate.timestamp;
  const query = q?.toLocaleLowerCase();
  const requestedCity = city?.toLocaleLowerCase();

  return summaries.filter((event) => {
    if (
      query !== undefined &&
      !event.title.toLocaleLowerCase().includes(query) &&
      !event.venue.toLocaleLowerCase().includes(query)
    ) {
      return false;
    }

    if (requestedCity !== undefined && event.city.toLocaleLowerCase() !== requestedCity) {
      return false;
    }

    if (lowerBound !== undefined || upperBound !== undefined) {
      const eventDate = parseISODate(event.date).timestamp;
      if (lowerBound !== undefined && eventDate < lowerBound) {
        return false;
      }
      if (upperBound !== undefined && eventDate > upperBound) {
        return false;
      }
    }

    if (maxPriceCents !== undefined) {
      const cheapest = getCheapestPrice(event);
      if (cheapest === undefined || cheapest > maxPriceCents) {
        return false;
      }
    }

    return onlyAvailable !== true || getAvailableSeats(event) > 0;
  });
}

export function sortEvents(summaries, sortBy) {
  requireSummaries(summaries);
  if (!['date', 'price', 'availability'].includes(sortBy)) {
    throw new DomainError('VALIDATION', `Unknown event sort option "${sortBy}".`);
  }

  const compare = (first, second) => {
    let primaryOrder = 0;
    if (sortBy === 'date') {
      parseISODate(first.date);
      parseISODate(second.date);
      primaryOrder = first.date.slice(0, 10).localeCompare(second.date.slice(0, 10));
    } else if (sortBy === 'price') {
      const firstPrice = getCheapestPrice(first);
      const secondPrice = getCheapestPrice(second);
      if (firstPrice === undefined) {
        primaryOrder = secondPrice === undefined ? 0 : 1;
      } else if (secondPrice === undefined) {
        primaryOrder = -1;
      } else {
        primaryOrder = firstPrice - secondPrice;
      }
    } else {
      primaryOrder = getAvailableSeats(second) - getAvailableSeats(first);
    }

    return primaryOrder || compareTitleAndId(first, second);
  };

  return mergeSort(summaries, compare);
}

export function searchEvents(summaries, criteria, sortBy) {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
