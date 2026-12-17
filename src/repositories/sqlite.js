import { DomainError } from '../domain/errors.js';

function eventFromRow(row) {
  if (row === undefined) {
    return undefined;
  }
  return {
    id: row.id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    date: row.date,
    organizerId: row.organizer_id,
    published: row.published === 1,
  };
}

function tierFromRow(row) {
  if (row === undefined) {
    return undefined;
  }
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    available: row.capacity - row.sold,
  };
}

function bookingFromRow(row) {
  if (row === undefined) {
    return undefined;
  }
  return {
    id: row.id,
    reference: row.reference,
    attendeeId: row.attendee_id,
    eventId: row.event_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    totalCents: row.total_cents,
    status: row.status,
  };
}

export class SqliteRepository {
  #database;

  constructor(database) {
    if (database === null || typeof database?.prepare !== 'function') {
      throw new TypeError('SQLite repository requires a database connection.');
    }
    this.#database = database;
  }

  #ensureUser(id) {
    this.#database.prepare('INSERT INTO users (id) VALUES (?) ON CONFLICT (id) DO NOTHING').run(id);
  }

  async createEvent(event) {
    this.#ensureUser(event.organizerId);
    this.#database
      .prepare(
        `INSERT INTO events (id, title, city, venue, date, organizer_id, published)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.id,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.organizerId,
        Number(event.published),
      );
    return event;
  }

  async getEventById(id) {
    const row = this.#database
      .prepare(
        `SELECT id, title, city, venue, date, organizer_id, published
         FROM events WHERE id = ?`,
      )
      .get(id);
    return eventFromRow(row);
  }

  async listEvents() {
    return this.#database
      .prepare(
        `SELECT id, title, city, venue, date, organizer_id, published
         FROM events WHERE ? = 1`,
      )
      .all(1)
      .map(eventFromRow);
  }

  async saveEvent(event) {
    this.#ensureUser(event.organizerId);
    this.#database
      .prepare(
        `INSERT INTO events (id, title, city, venue, date, organizer_id, published)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           title = excluded.title,
           city = excluded.city,
           venue = excluded.venue,
           date = excluded.date,
           organizer_id = excluded.organizer_id,
           published = excluded.published`,
      )
      .run(
        event.id,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.organizerId,
        Number(event.published),
      );
    return event;
  }

  async createTier(tier) {
    this.#database
      .prepare(
        `INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.capacity - tier.available,
      );
    return tier;
  }

  async getTierById(id) {
    const row = this.#database
      .prepare(
        `SELECT id, event_id, name, price_cents, capacity, sold
         FROM ticket_tiers WHERE id = ?`,
      )
      .get(id);
    return tierFromRow(row);
  }

  async listTiersByEventId(eventId) {
    return this.#database
      .prepare(
        `SELECT id, event_id, name, price_cents, capacity, sold
         FROM ticket_tiers WHERE event_id = ?`,
      )
      .all(eventId)
      .map(tierFromRow);
  }

  async saveTier(tier) {
    this.#database
      .prepare(
        `INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           event_id = excluded.event_id,
           name = excluded.name,
           price_cents = excluded.price_cents,
           capacity = excluded.capacity,
           sold = excluded.sold`,
      )
      .run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.capacity - tier.available,
      );
    return tier;
  }

  async createBooking(booking) {
    this.#database.exec('BEGIN IMMEDIATE;');
    try {
      const reservation = this.#database
        .prepare(
          `UPDATE ticket_tiers
           SET sold = sold + ?
           WHERE id = ? AND sold + ? <= capacity`,
        )
        .run(booking.quantity, booking.tierId, booking.quantity);

      if (reservation.changes !== 1) {
        throw new DomainError('SOLD_OUT', 'Not enough tickets remain in this tier.');
      }

      this.#ensureUser(booking.attendeeId);
      this.#database
        .prepare(
          `INSERT INTO bookings
             (id, reference, attendee_id, event_id, tier_id, quantity, total_cents, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          booking.id,
          booking.reference,
          booking.attendeeId,
          booking.eventId,
          booking.tierId,
          booking.quantity,
          booking.totalCents,
          booking.status,
        );
      this.#database.exec('COMMIT;');
      return booking;
    } catch (error) {
      this.#database.exec('ROLLBACK;');
      throw error;
    }
  }

  async getBookingByReference(reference) {
    const row = this.#database
      .prepare(
        `SELECT id, reference, attendee_id, event_id, tier_id, quantity, total_cents, status
         FROM bookings WHERE reference = ?`,
      )
      .get(reference);
    return bookingFromRow(row);
  }

  async saveBooking(booking) {
    this.#database
      .prepare(
        `INSERT INTO bookings
           (id, reference, attendee_id, event_id, tier_id, quantity, total_cents, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (reference) DO UPDATE SET
           attendee_id = excluded.attendee_id,
           event_id = excluded.event_id,
           tier_id = excluded.tier_id,
           quantity = excluded.quantity,
           total_cents = excluded.total_cents,
           status = excluded.status`,
      )
      .run(
        booking.id,
        booking.reference,
        booking.attendeeId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.totalCents,
        booking.status,
      );
    return booking;
  }
}
