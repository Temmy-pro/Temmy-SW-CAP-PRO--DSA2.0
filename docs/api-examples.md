# Build 4 API examples

Start the server with `npm start`. The API listens on port 3000 by default.
Every request that acts for a user includes the temporary `x-user-id` header.
Prices are whole cents. The mock payment endpoint accepts a `decline` boolean;
it never accepts or receives card details.

Each server start seeds the in-memory store with a published `Summer Sounds`
demo event in Lagos. It has a General Admission tier priced at 5,000 cents with
50 tickets; its date is set 30 days after startup. Check `GET /api/events` to
see it. The data resets when the server restarts.

## Create and publish an event in the interactive docs

Open [http://localhost:3000/docs](http://localhost:3000/docs)
(also available at `/api-docs.html`),
select **Authorize**, and enter an organizer id such as `organizer-1` for the
`x-user-id` header. Run these operations in order:

1. **POST `/api/events`** with the event details. Copy the returned `id`.
2. **POST `/api/events/{id}/tiers`** using that id and a tier name, whole-cent
   price, and capacity.
3. **POST `/api/events/{id}/publish`** using the same organizer id.

The event is a draft after step 1 and won't appear in **GET `/api/events`**
until you complete step 3. Use the same `x-user-id` for all three operations.

## Create an event

```sh
curl -X POST http://localhost:3000/api/events \
  -H "content-type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Central Hall","date":"2027-01-20"}'
```

## Add a ticket tier

Use the event `id` returned by the create call.

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "content-type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'
```

## Publish the event

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/publish \
  -H "x-user-id: organizer-1"
```

## Search, filter and sort published events

```sh
curl "http://localhost:3000/api/events?q=meetup&city=Lagos&maxPriceCents=6000&onlyAvailable=true&sortBy=price"
```

Supported search parameters are `q`, `city`, inclusive `from` and `to` dates,
`maxPriceCents`, `onlyAvailable` (`true` or `false`), and `sortBy` (`date`,
`price`, or `availability`).

## Book tickets

Use the event `id` and tier `id` returned by earlier calls.

```sh
curl -X POST http://localhost:3000/api/bookings \
  -H "content-type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"eventId":"EVENT_ID","tierId":"TIER_ID","quantity":2}'
```

## Pay for a booking

Use the booking `reference` returned by the book call. A declined attempt can
be simulated with `{"decline":true}` and leaves the booking pending.

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "content-type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"decline":false}'
```

## Cancel an unpaid booking

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/cancel \
  -H "x-user-id: attendee-1"
```
