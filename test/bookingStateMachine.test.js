import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertTransition,
  BOOKING_STATES,
  BOOKING_TRANSITIONS,
  canTransition,
} from '../src/domain/bookingStateMachine.js';
import { DomainError } from '../src/domain/errors.js';

test('every declared booking transition is allowed', () => {
  for (const [from, destinations] of Object.entries(BOOKING_TRANSITIONS)) {
    for (const to of destinations) {
      assert.equal(canTransition(from, to), true, `${from} -> ${to}`);
      assert.doesNotThrow(() => assertTransition(from, to));
    }
  }
});

test('every other state pair is rejected with INVALID_TRANSITION', () => {
  for (const from of BOOKING_STATES) {
    for (const to of BOOKING_STATES) {
      if (canTransition(from, to)) {
        continue;
      }

      assert.equal(canTransition(from, to), false, `${from} -> ${to}`);
      assert.throws(
        () => assertTransition(from, to),
        (error) => error instanceof DomainError && error.code === 'INVALID_TRANSITION',
      );
    }
  }
});

test('unknown booking states are rejected', () => {
  assert.equal(canTransition('unknown', 'paid'), false);
  assert.throws(() => assertTransition('pending', 'unknown'), { code: 'INVALID_TRANSITION' });
});
