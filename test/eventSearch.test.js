import test from 'node:test';
import assert from 'node:assert/strict';
import { filterEvents, searchEvents, sortEvents } from '../src/domain/eventSearch.js';

function event(id, title, city, venue, date, tiers = []) {
  return { id, title, city, venue, date, tiers };
}

const summaries = [
  event('1', 'Lagos Tech Meetup', 'Lagos', 'Freedom Park', '2026-12-05T17:00:00', [
    { priceCents: 2500, available: 2 },
    { priceCents: 1500, available: 0 },
  ]),
  event('2', 'Abuja Jazz Night', 'Abuja', 'City Hall', '2026-12-05T20:00:00', [
    { priceCents: 1000, available: 8 },
  ]),
  event('3', 'Lagos Food Fair', 'Lagos', 'Jazz Garden', '2026-12-06', [
    { priceCents: 3000, available: 5 },
  ]),
  event('4', 'No tiers event', 'Lagos', 'Open Grounds', '2026-12-04'),
];

test('S05: query matches title or venue without regard to case', () => {
  assert.deepEqual(
    filterEvents(summaries, { q: 'JAZZ' }).map((item) => item.id),
    ['2', '3'],
  );
});

test('S05: city matching ignores case and otherwise matches exactly', () => {
  assert.deepEqual(
    filterEvents(summaries, { city: 'lagos' }).map((item) => item.id),
    ['1', '3', '4'],
  );
});

test('S05: maximum price uses the cheapest tier and excludes events without tiers', () => {
  const result = searchEvents(summaries, { maxPriceCents: 1500 }, 'price');

  assert.deepEqual(result.map((item) => item.id), ['2', '1']);
});

test('S05: date sorting is earliest first and breaks same-day ties by title then id', () => {
  const result = sortEvents(summaries, 'date');

  assert.deepEqual(result.map((item) => item.id), ['4', '2', '1', '3']);
});

test('S05: date-only upper bound includes events throughout that day', () => {
  assert.deepEqual(
    filterEvents(summaries, { to: '2026-12-05' }).map((item) => item.id),
    ['1', '2', '4'],
  );
});

test('S05: invalid dates, fractional prices, and unknown sorts fail with VALIDATION', () => {
  assert.throws(() => filterEvents(summaries, { from: '2026-02-30' }), { code: 'VALIDATION' });
  assert.throws(() => filterEvents(summaries, { maxPriceCents: 2.5 }), { code: 'VALIDATION' });
  assert.throws(() => searchEvents(summaries, {}, 'random'), { code: 'VALIDATION' });
});

test('S05: filtering and sorting return new lists without changing the original list', () => {
  const original = [...summaries];
  const filtered = filterEvents(summaries, { city: 'Lagos' });
  const sorted = sortEvents(summaries, 'price');

  assert.notStrictEqual(filtered, summaries);
  assert.notStrictEqual(sorted, summaries);
  assert.deepEqual(summaries, original);
});

test('price sorting puts events without tiers last and breaks ties by title then id', () => {
  const tied = [
    event('b', 'Beta', 'Lagos', 'Hall', '2026-12-05', [{ priceCents: 100, available: 1 }]),
    event('2', 'Alpha', 'Lagos', 'Hall', '2026-12-05', [{ priceCents: 100, available: 1 }]),
    event('1', 'Alpha', 'Lagos', 'Hall', '2026-12-05', [{ priceCents: 100, available: 1 }]),
    event('none', 'No tier', 'Lagos', 'Hall', '2026-12-05'),
  ];

  assert.deepEqual(sortEvents(tied, 'price').map((item) => item.id), ['1', '2', 'b', 'none']);
});

test('availability sorting uses remaining seats and breaks ties by title then id', () => {
  const result = sortEvents(summaries, 'availability');

  assert.deepEqual(result.map((item) => item.id), ['2', '3', '1', '4']);
});

test('onlyAvailable removes sold-out events', () => {
  assert.deepEqual(
    filterEvents(summaries, { onlyAvailable: true }).map((item) => item.id),
    ['1', '2', '3'],
  );
});

test('searching and sorting an empty list returns a new empty list', () => {
  const empty = [];
  const result = searchEvents(empty, {}, 'date');

  assert.deepEqual(result, []);
  assert.notStrictEqual(result, empty);
});

test('event search rejects invalid inputs with VALIDATION', () => {
  assert.throws(() => filterEvents(null, {}), { code: 'VALIDATION' });
  assert.throws(() => filterEvents(summaries, { to: 'not-a-date' }), { code: 'VALIDATION' });
  assert.throws(() => sortEvents(summaries, 'unknown'), { code: 'VALIDATION' });
});
