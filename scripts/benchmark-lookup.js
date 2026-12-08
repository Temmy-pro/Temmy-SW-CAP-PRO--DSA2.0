const BOOKINGS = 100_000;
const LOOKUPS = 500;

const bookings = Array.from({ length: BOOKINGS }, (_, index) => ({
  reference: `BOOKING-${String(index).padStart(6, '0')}`,
}));
const bookingsByReference = new Map(
  bookings.map((booking) => [booking.reference, booking]),
);
const targets = Array.from({ length: LOOKUPS }, (_, index) =>
  bookings[bookings.length - 1 - index].reference,
);

const mapStart = process.hrtime.bigint();
for (const reference of targets) {
  bookingsByReference.get(reference);
}
const mapElapsed = Number(process.hrtime.bigint() - mapStart) / 1e6;

const arrayStart = process.hrtime.bigint();
for (const reference of targets) {
  bookings.find((booking) => booking.reference === reference);
}
const arrayElapsed = Number(process.hrtime.bigint() - arrayStart) / 1e6;

console.log(`Lookups: ${LOOKUPS}; bookings: ${BOOKINGS}`);
console.log(`Map.get:   ${mapElapsed.toFixed(3)} ms`);
console.log(`Array.find: ${arrayElapsed.toFixed(3)} ms`);
