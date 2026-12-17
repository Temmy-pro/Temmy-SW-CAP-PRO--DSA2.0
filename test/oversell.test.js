import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db/connection.js';
import { createApp } from '../src/http/app.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

async function withTemporaryRepository(callback) {
  const directory = await mkdtemp(join(tmpdir(), 'ticketing-test-'));
  const databasePath = join(directory, 'ticketing.sqlite');
  let database = openDatabase(databasePath);

  try {
    await callback({
      database,
      databasePath,
      repository: new SqliteRepository(database),
      reopen() {
        database.close();
        database = openDatabase(databasePath);
        return new SqliteRepository(database);
      },
    });
  } finally {
    database.close();
    await rm(directory, { recursive: true, force: true });
  }
}

async function withServer(server, callback) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('50 simultaneous SQLite bookings for one seat produce one success and 49 SOLD_OUT errors', async () => {
  await withTemporaryRepository(async ({ repository }) => {
    const eventService = createEventService(repository);
    const bookingService = createBookingService(repository);
    const event = await eventService.createEvent(
      { title: 'Concurrency Test', city: 'Lagos', venue: 'Hall', date: '2027-07-18' },
      'organizer',
    );
    const tier = await eventService.addTier(
      event.id,
      { name: 'General', priceCents: 1000, capacity: 1 },
      'organizer',
    );
    await eventService.publishEvent(event.id, 'organizer');

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, index) =>
        bookingService.createBooking(
          { eventId: event.id, tierId: tier.id, quantity: 1 },
          `attendee-${index}`,
        ).then(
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

    assert.equal(results.filter((result) => result === 'success').length, 1);
    assert.equal(results.filter((result) => result === 'sold_out').length, 49);
    assert.equal(finalTier.available, 0);
    assert.equal(finalTier.capacity - finalTier.available, 1);
  });
});

test('SQLite repository data remains available after closing and reopening the database', async () => {
  await withTemporaryRepository(async ({ repository, reopen }) => {
    let eventId;
    await withServer(createApp({ repository }), async (baseUrl) => {
      const eventResponse = await fetch(`${baseUrl}/api/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-user-id': 'organizer' },
        body: JSON.stringify({
          title: 'Persistent Event',
          city: 'Lagos',
          venue: 'Hall',
          date: '2027-07-18',
        }),
      });
      const event = await eventResponse.json();
      eventId = event.id;

      const tierResponse = await fetch(`${baseUrl}/api/events/${eventId}/tiers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-user-id': 'organizer' },
        body: JSON.stringify({ name: 'General', priceCents: 1000, capacity: 1 }),
      });
      assert.equal(tierResponse.status, 201);

      const publishResponse = await fetch(`${baseUrl}/api/events/${eventId}/publish`, {
        method: 'POST',
        headers: { 'x-user-id': 'organizer' },
      });
      assert.equal(publishResponse.status, 200);
    });

    const reopenedRepository = reopen();
    await withServer(createApp({ repository: reopenedRepository }), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/events`);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.events.length, 1);
      assert.equal(result.events[0].id, eventId);
    });
  });
});
