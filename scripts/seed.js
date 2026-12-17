import { openDatabase } from '../src/db/connection.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';

const database = openDatabase();
const repository = new SqliteRepository(database);
const seedEventId = 'seed-event-build-5';

try {
  if (await repository.getEventById(seedEventId) !== undefined) {
    console.log('Database is already seeded.');
  } else {
    const event = {
      id: seedEventId,
      title: 'Build 5 Ticketing Demo',
      city: 'Lagos',
      venue: 'Freedom Park',
      date: '2027-07-18',
      organizerId: 'seed-organizer',
      published: true,
    };
    await repository.createEvent(event);
    await repository.createTier({
      id: 'seed-tier-build-5',
      eventId: event.id,
      name: 'General Admission',
      priceCents: 5000,
      capacity: 100,
      available: 100,
    });
    console.log('Database seeded with the Build 5 demo event.');
  }
} finally {
  database.close();
}
