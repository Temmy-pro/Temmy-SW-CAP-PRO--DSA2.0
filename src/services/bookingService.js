import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { mockPaymentGateway } from '../lib/mockPaymentGateway.js';

const REPOSITORY_METHODS = [
  'getEventById',
  'getTierById',
  'saveTier',
  'createBooking',
  'getBookingByReference',
  'saveBooking',
];

function requireRepository(repository) {
  if (
    repository === null ||
    typeof repository !== 'object' ||
    REPOSITORY_METHODS.some((method) => typeof repository[method] !== 'function')
  ) {
    throw new TypeError('Booking service requires a compatible repository.');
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

function requireOwner(booking, userId) {
  if (booking.attendeeId !== userId) {
    throw new DomainError('FORBIDDEN', 'Only the attendee who made this booking can change it.');
  }
}

async function findBooking(repository, reference) {
  requireText(reference, 'Booking reference');
  const booking = await repository.getBookingByReference(reference);
  if (booking === undefined) {
    throw new DomainError('NOT_FOUND', `Booking "${reference}" was not found.`);
  }
  return booking;
}

export function createBookingService(repository, paymentGateway = mockPaymentGateway) {
  requireRepository(repository);
  if (paymentGateway === null || typeof paymentGateway?.charge !== 'function') {
    throw new TypeError('Booking service requires a payment gateway with a charge method.');
  }

  return {
    async createBooking(details, attendeeId) {
      if (details === null || typeof details !== 'object' || Array.isArray(details)) {
        throw new DomainError('VALIDATION', 'Booking details must be an object.');
      }
      const userId = requireUserId(attendeeId);
      const { eventId, tierId, quantity } = details;
      requireText(eventId, 'Event id');
      requireText(tierId, 'Tier id');
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError('VALIDATION', 'A booking must be for 1 to 10 tickets.');
      }

      const event = await repository.getEventById(eventId);
      if (event === undefined) {
        throw new DomainError('NOT_FOUND', `Event "${eventId}" was not found.`);
      }
      if (!event.published) {
        throw new DomainError('INVALID_STATE', 'Tickets can only be booked for a published event.');
      }

      const tier = await repository.getTierById(tierId);
      if (tier === undefined || tier.eventId !== event.id) {
        throw new DomainError('NOT_FOUND', `Ticket tier "${tierId}" was not found.`);
      }
      if (tier.available < quantity) {
        throw new DomainError('SOLD_OUT', `Only ${tier.available} ticket(s) remain in this tier.`);
      }

      const totalCents = tier.priceCents * quantity;
      if (!Number.isSafeInteger(totalCents)) {
        throw new DomainError('VALIDATION', 'Booking total must be a safe whole number of cents.');
      }
      const reference = newReference();
      if (await repository.getBookingByReference(reference) !== undefined) {
        throw new DomainError('CONFLICT', 'Could not create a unique booking reference.');
      }

      const booking = {
        id: newId(),
        reference,
        attendeeId: userId,
        eventId: event.id,
        tierId: tier.id,
        quantity,
        totalCents,
        status: 'pending',
      };
      tier.available -= quantity;
      await repository.saveTier(tier);
      return repository.createBooking(booking);
    },

    async payBooking(reference, attendeeId, options = {}) {
      const booking = await findBooking(repository, reference);
      const userId = requireUserId(attendeeId);
      requireOwner(booking, userId);
      if (options === null || typeof options !== 'object' || Array.isArray(options)) {
        throw new DomainError('VALIDATION', 'Payment options must be an object.');
      }
      const { decline = false } = options;
      if (typeof decline !== 'boolean') {
        throw new DomainError('VALIDATION', 'The decline option must be a boolean.');
      }
      assertTransition(booking.status, 'paid');

      const result = await paymentGateway.charge({
        amountCents: booking.totalCents,
        decline,
      });
      if (result.status === 'declined') {
        throw new DomainError('PAYMENT_DECLINED', 'The mock payment was declined.');
      }
      if (result.status !== 'succeeded') {
        throw new TypeError('Payment gateway returned an unsupported result.');
      }

      booking.status = 'paid';
      return repository.saveBooking(booking);
    },

    async cancelBooking(reference, attendeeId) {
      const booking = await findBooking(repository, reference);
      const userId = requireUserId(attendeeId);
      requireOwner(booking, userId);
      if (booking.status !== 'pending') {
        throw new DomainError('INVALID_TRANSITION', 'Only unpaid bookings can be cancelled in this build.');
      }
      assertTransition(booking.status, 'cancelled');

      const tier = await repository.getTierById(booking.tierId);
      if (tier === undefined) {
        throw new DomainError('NOT_FOUND', `Ticket tier "${booking.tierId}" was not found.`);
      }
      tier.available += booking.quantity;
      booking.status = 'cancelled';
      await repository.saveTier(tier);
      return repository.saveBooking(booking);
    },
  };
}
