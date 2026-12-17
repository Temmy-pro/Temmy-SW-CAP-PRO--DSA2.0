import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db/connection.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

const directory = await mkdtemp(join(tmpdir(), 'ticketing-oversell-'));
const database = openDatabase(join(directory, 'oversell.sqlite'));

try {
  const repository = new SqliteRepository(database);
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository);
  const event = await eventService.createEvent(
    {
      title: 'Last Seat Concurrency Demo',
      city: 'Lagos',
      venue: 'Freedom Park',
      date: '2027-07-18',
    },
    'demo-organizer',
  );
  const tier = await eventService.addTier(
    event.id,
    { name: 'Last Seat', priceCents: 5000, capacity: 1 },
    'demo-organizer',
  );
  await eventService.publishEvent(event.id, 'demo-organizer');

  const results = await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      bookingService
        .createBooking({ eventId: event.id, tierId: tier.id, quantity: 1 }, `demo-attendee-${index}`)
        .then(
          () => 'success',
          (error) => {
            if (error.code === 'SOLD_OUT') {
              return 'sold_out';
            }
            throw error;
          },
        ),
    ),
  );
  const finalTier = await repository.getTierById(tier.id);
  const successes = results.filter((result) => result === 'success').length;
  const soldOut = results.filter((result) => result === 'sold_out').length;
  const seatsSold = finalTier.capacity - finalTier.available;

  console.log('After database fix:');
  console.log(`Booking requests: ${results.length}`);
  console.log(`Bookings succeeded: ${successes}`);
  console.log(`SOLD_OUT responses: ${soldOut}`);
  console.log(`Seats sold: ${seatsSold}/${finalTier.capacity}`);
} finally {
  database.close();
  await rm(directory, { recursive: true, force: true });
}
