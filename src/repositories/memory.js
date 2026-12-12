export class MemoryRepository {
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();

  async createEvent(event) {
    this.#events.set(event.id, event);
    return event;
  }

  async getEventById(id) {
    return this.#events.get(id);
  }

  async listEvents() {
    return Array.from(this.#events.values());
  }

  async saveEvent(event) {
    this.#events.set(event.id, event);
    return event;
  }

  async createTier(tier) {
    this.#tiers.set(tier.id, tier);
    return tier;
  }

  async getTierById(id) {
    return this.#tiers.get(id);
  }

  async listTiersByEventId(eventId) {
    return Array.from(this.#tiers.values()).filter((tier) => tier.eventId === eventId);
  }

  async saveTier(tier) {
    this.#tiers.set(tier.id, tier);
    return tier;
  }

  async createBooking(booking) {
    this.#bookings.set(booking.reference, booking);
    return booking;
  }

  async getBookingByReference(reference) {
    return this.#bookings.get(reference);
  }

  async saveBooking(booking) {
    this.#bookings.set(booking.reference, booking);
    return booking;
  }
}
