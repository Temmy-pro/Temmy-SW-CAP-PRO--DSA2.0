import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  findBookingByReference,
  joinWaitlist,
} from '../src/domain/inventory.js';
import { DomainError } from '../src/domain/errors.js';

const store = createStore();
const event = createEvent(store, {
  title: 'Summer Sounds',
  city: 'Lagos',
  venue: 'Freedom Park',
  date: '2027-07-18',
});
const tier = addTier(store, event.id, {
  name: 'General Admission',
  priceCents: 5000,
  capacity: 3,
});

const adaBooking = bookTickets(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Ada',
  quantity: 2,
});
console.log(`Ada books 2 of ${tier.capacity} seats (reference ${adaBooking.reference}).`);

try {
  bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Bayo',
    quantity: 2,
  });
} catch (error) {
  if (!(error instanceof DomainError)) {
    throw error;
  }
  console.log(`Bayo is refused: ${error.code} (${error.message})`);
}

const bayoBooking = bookTickets(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Bayo',
  quantity: 1,
});
console.log(`Bayo books the last seat (reference ${bayoBooking.reference}); the tier is sold out.`);

const firstInLine = joinWaitlist(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Chika',
});
joinWaitlist(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Dara',
});
console.log(`${firstInLine.attendeeName} and Dara join the waitlist.`);

const foundBooking = findBookingByReference(store, adaBooking.reference);
console.log(`Booking lookup finds ${foundBooking.attendeeName} by reference ${foundBooking.reference}.`);

cancelBooking(store, adaBooking.reference);
const nextInLine = store.waitlistsByTierId.get(tier.id).peek();
console.log(`Ada cancels and releases ${adaBooking.quantity} seats.`);
console.log(`${nextInLine.attendeeName} is next in line.`);
