import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSort } from '../src/domain/sorting.js';

test('mergeSort returns a stable, sorted copy without changing its input', () => {
  const first = { key: 2, order: 'first' };
  const second = { key: 1, order: 'second' };
  const third = { key: 2, order: 'third' };
  const items = [first, second, third];
  const result = mergeSort(items, (left, right) => left.key - right.key);

  assert.deepEqual(result, [second, first, third]);
  assert.notStrictEqual(result, items);
  assert.deepEqual(items, [first, second, third]);
});

test('mergeSort returns a new empty list for empty input', () => {
  const items = [];
  const result = mergeSort(items, () => 0);

  assert.deepEqual(result, []);
  assert.notStrictEqual(result, items);
});

test('mergeSort reports invalid inputs with VALIDATION', () => {
  assert.throws(() => mergeSort('not an array', () => 0), { code: 'VALIDATION' });
  assert.throws(() => mergeSort([], null), { code: 'VALIDATION' });
});
