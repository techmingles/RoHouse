# 04 — API Specification

Base URL: `/api`. JSON in, JSON out. All dates `YYYY-MM-DD`. All money **integer paise (INR)**. Locale defaults: `en-IN`, timezone `Asia/Kolkata`.

**Conventions**

- Errors: `{ "error": { "code": "...", "message": "...", "details": {} } }`
- Auth: session cookie (Auth.js). Admin endpoints additionally check role server-side.
- Validation: Zod; invalid input → `422 VALIDATION_ERROR` with field paths in `details`.
- Idempotency: `POST /api/bookings` accepts `Idempotency-Key` header; payment webhook dedupes by event id + booking state.
- Phone inputs accepted as 10-digit Indian mobile or `+91…`; normalized to E.164.

---

## Public endpoints

### `GET /api/listings`

Search published listings.

**Query**

| param                           | type                                                 | notes                                                                         |
| ------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `destination`                   | string                                               | matches city / region / neighborhood / title (e.g. `Goa`, `Anjuna`, `Bandra`) |
| `checkIn`, `checkOut`           | date                                                 | both or neither                                                               |
| `adults`, `children`, `infants` | int                                                  | default 1/0/0                                                                 |
| `minPrice`, `maxPrice`          | int (**₹ per night**, major units)                   | e.g. `1000`, `5000`                                                           |
| `amenities`                     | csv keys                                             | AND semantics                                                                 |
| `type`                          | property_type csv                                    | OR semantics                                                                  |
| `bedrooms`, `bathrooms`         | int min                                              |                                                                               |
| `sort`                          | `recommended\|price_asc\|price_desc\|newest\|rating` |                                                                               |
| `page`, `perPage`               | int                                                  | default 1 / 24, max 48                                                        |

**200**

```json
{
  "data": [
    {
      "id": "…",
      "slug": "goa-anjuna-sunlit-2bhk",
      "title": "Casa Anjuna — Sunlit 2BHK near Vagator",
      "city": "Goa",
      "neighborhood": "Anjuna",
      "country": "IN",
      "propertyType": "APARTMENT",
      "coverImage": { "url": "…", "alt": "…" },
      "rating": 4.8,
      "reviewCount": 42,
      "maxGuests": 4,
      "bedrooms": 2,
      "beds": 2,
      "bathrooms": 1,
      "basePricePaise": 250000,
      "currency": "INR",
      "amenities": ["wifi", "kitchen", "ac"],
      "totalPaise": 1500000,
      "nights": 5,
      "available": true
    }
  ],
  "meta": { "total": 37, "page": 1, "perPage": 24, "totalPages": 2 }
}
```

> `totalPaise` is present only when dates are supplied. Unavailable listings are filtered out.

---

### `GET /api/listings/:slug`

**200:** full listing — description, host summary, images[], amenities[], pricing config, cancellationPolicy, min/max nights, advance notice, check-in/out times (IST), location (area-level only).
**404** `NOT_FOUND` if not published (unless admin with `?preview=1`).

---

### `GET /api/listings/:id/availability?from=&to=`

Returns day-level state for the calendar.

**200**

```json
{
  "listingId": "…",
  "from": "2026-06-01",
  "to": "2026-06-30",
  "minNights": 3,
  "maxNights": 30,
  "advanceNoticeDays": 1,
  "days": [
    { "date": "2026-06-01", "available": true, "pricePaise": 250000 },
    { "date": "2026-06-02", "available": false, "reason": "BOOKED" },
    { "date": "2026-06-03", "available": false, "reason": "BLOCKED" },
    { "date": "2026-06-04", "available": true, "pricePaise": 320000, "override": true }
  ]
}
```

- Range max 370 days. `from` defaults to today. Prices in paise.
- Never cached (`Cache-Control: no-store`).

---

### `POST /api/listings/:id/price`

Server-authoritative quote (used by the price panel on every change).

**Body**

```json
{
  "checkIn": "2026-06-12",
  "checkOut": "2026-06-17",
  "adults": 2,
  "children": 0,
  "infants": 0
}
```

**200**

```json
{
  "available": true,
  "nights": 5,
  "nightlyBreakdown": [{ "date": "2026-06-12", "pricePaise": 250000 }, "…"],
  "nightlyTotalPaise": 1250000,
  "discountPaise": 0,
  "extraGuestFeePaise": 0,
  "cleaningFeePaise": 100000,
  "serviceFeePaise": 150000,
  "taxPaise": 0,
  "totalPaise": 1500000,
  "totalFormatted": "₹15,000",
  "currency": "INR",
  "minNights": 3
}
```

**409** `DATE_UNAVAILABLE` / **422** `MIN_NIGHTS` / `MAX_GUESTS` with the same shape plus `error`.

---

### `POST /api/bookings`

Create a booking + Razorpay Order.

**Body**

```json
{
  "listingId": "…",
  "checkIn": "2026-06-12",
  "checkOut": "2026-06-17",
  "adults": 2,
  "children": 0,
  "infants": 0,
  "guest": {
    "name": "Ananya Sharma",
    "email": "ananya@example.com",
    "phone": "9876543210"
  },
  "notes": "Late arrival around 10 pm",
  "acceptPolicy": true
}
```

**Server steps**

1. Validate body + `acceptPolicy` + Indian mobile normalization.
2. Load listing (must be `PUBLISHED`).
3. Recompute price from DB (`calculatePrice`) — ignore any client price.
4. Re-check availability inside a `SERIALIZABLE` transaction with `FOR UPDATE` on the listing row.
5. Insert `PENDING` booking, `expires_at = now() + 15m`, reference `RH-XXXXXX`.
6. Call `payments.createOrder({ amountPaise: totalPaise, currency: 'INR', receipt: reference })` → store `payment_order_id`.
7. Return `{ bookingReference, razorpayOrderId, razorpayKeyId, amountPaise, currency, prefill, expiresAt }`.

**201**

```json
{
  "bookingReference": "RH-7F3K9Q",
  "razorpayOrderId": "order_Q2x9AbCdEfGhIj",
  "razorpayKeyId": "rzp_test_…",
  "amountPaise": 1500000,
  "currency": "INR",
  "prefill": {
    "name": "Ananya Sharma",
    "email": "ananya@example.com",
    "contact": "+919876543210"
  },
  "expiresAt": "2026-06-01T10:15:00Z"
}
```

**Errors:** `422 VALIDATION_ERROR`, `409 DATE_UNAVAILABLE`, `409 CONFLICT` (constraint hit), `422 MIN_NIGHTS`, `422 MAX_GUESTS`, `429 RATE_LIMITED`, `502 PAYMENT_FAILED`.

---

### `POST /api/payments/verify`

Called by the browser after Razorpay Checkout succeeds.

**Body:** `{ "bookingReference": "RH-7F3K9Q", "razorpayPaymentId": "pay_…", "razorpayOrderId": "order_…", "razorpaySignature": "…" }`
**Server:** verify HMAC SHA256 (`order_id|payment_id` with key secret), confirm order belongs to booking, mark `CONFIRMED` + `PAID`, store `payment_id`, send confirmation email.
**200:** `{ "status": "CONFIRMED", "reference": "RH-7F3K9Q" }` · **400** `INVALID_SIGNATURE` · **409** `CONFLICT`.

---

### `GET /api/bookings/:reference?email=`

Guest lookup. Requires matching email (case-insensitive) — prevents enumeration.

**200:** reference, status, paymentStatus, listing (title, city, cover, area, address **only if CONFIRMED**), dates, guests, price breakdown (paise), policy, createdAt.

---

### `POST /api/bookings/:reference/cancel`

Guest cancellation (only if policy window allows and status `CONFIRMED`).
**200** `{ status: "CANCELLED", refundEligible: true }` · **409** `CANCELLATION_NOT_ALLOWED`.

---

### `POST /api/webhooks/razorpay`

- Verify `X-Razorpay-Signature` (HMAC SHA256 of raw body with webhook secret).
- `payment.captured` → `CONFIRMED` + `PAID`; `payment.failed` → keep `PENDING`/mark `FAILED`; `refund.processed` → `REFUNDED` / `PARTIALLY_REFUNDED`.
- Re-verify captured amount equals booking `total_paise` before confirming.
- Idempotent: skip if booking already in target state; record processed event ids.
- Always `200` on handled events; `400` on bad signature.

---

## Booking Assistant endpoints (local LLM — see `09-ai-booking-assistant.md`)

### `POST /api/assistant/chat` (streaming `text/event-stream`)

**Body**

```json
{
  "conversationId": null,
  "message": "Is my booking RH-7F3K9Q confirmed, and what's the cancellation policy?",
  "context": { "listingSlug": null, "bookingReference": "RH-7F3K9Q", "email": null }
}
```

**Behavior**

- Server runs a bounded tool-calling loop (max 4 tool calls) against the local LLM (Ollama).
- Tools are **read-only domain services** — `lookupBooking`, `searchListings`, `checkAvailability`, `quotePrice`, `getListing`, `getCancellationPolicy` — with identity checks (booking lookup needs reference + email, or signed-in user owning the booking).
- If the user has not verified an email for a reference, the assistant asks for it; it never discloses booking details otherwise.
- Streams SSE events: `token`, `tool` (name only, no args leaked), `done` (with `conversationId`, `links[]`, `sources[]`), `error`.
- **Never performs writes** (no cancel/refund/book via chat in v1) — it returns deep links to the relevant page/action instead.

**200 (stream)** · **429 RATE_LIMITED** (20 messages / 10 min / IP) · **503 ASSISTANT_UNAVAILABLE** (model down; UI falls back to FAQ + support email).

---

## Admin endpoints (role: MANAGER | ADMIN)

### Listings

| Method   | Path                                            | Notes                                                                    |
| -------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| `GET`    | `/api/admin/listings`                           | filters: `status`, `q`, `city`, `page`                                   |
| `POST`   | `/api/admin/listings`                           | create draft; returns id + slug                                          |
| `GET`    | `/api/admin/listings/:id`                       | full record incl. drafts                                                 |
| `PATCH`  | `/api/admin/listings/:id`                       | partial update; publish when `status: 'PUBLISHED'` and validation passes |
| `DELETE` | `/api/admin/listings/:id`                       | archives if bookings exist, else hard-deletes                            |
| `POST`   | `/api/admin/listings/:id/duplicate`             | copies fields + images, `DRAFT`, slug `-copy`                            |
| `POST`   | `/api/admin/listings/:id/images`                | multipart; max 10 MB; jpg/png/webp/avif                                  |
| `PATCH`  | `/api/admin/listings/:id/images/reorder`        | `{ order: [imageId…] }`, first becomes cover                             |
| `DELETE` | `/api/admin/listings/:id/images/:imageId`       |                                                                          |
| `POST`   | `/api/admin/listings/:id/overrides`             | seasonal price rows                                                      |
| `DELETE` | `/api/admin/listings/:id/overrides/:overrideId` |                                                                          |

**PATCH body (partial, prices in paise)**

```json
{
  "title": "Casa Anjuna — Sunlit 2BHK near Vagator",
  "description": "…",
  "propertyType": "APARTMENT",
  "status": "PUBLISHED",
  "city": "Goa",
  "state": "Goa",
  "country": "IN",
  "neighborhood": "Anjuna",
  "maxGuests": 4,
  "bedrooms": 2,
  "beds": 2,
  "bathrooms": 1,
  "basePricePaise": 250000,
  "cleaningFeePaise": 100000,
  "minNights": 2,
  "maxNights": 30,
  "advanceNoticeDays": 1,
  "cancellationPolicy": "MODERATE",
  "amenities": ["wifi", "kitchen", "ac", "power_backup"]
}
```

Publish validation failures → `422` with `details.fields`.

### Blocks & calendar

| Method   | Path                                       | Notes                                                               |
| -------- | ------------------------------------------ | ------------------------------------------------------------------- |
| `GET`    | `/api/admin/calendar?from=&to=&listingId=` | rows of listings with days + bookings + blocks                      |
| `POST`   | `/api/admin/listings/:id/blocks`           | `{ startDate, endDate, reason, note }`; `409` if overlaps a booking |
| `DELETE` | `/api/admin/blocks/:blockId`               |                                                                     |
| `GET`    | `/api/admin/listings/:id/ical`             | `.ics` export (text/calendar)                                       |

### Bookings

| Method  | Path                             | Notes                                                                                 |
| ------- | -------------------------------- | ------------------------------------------------------------------------------------- |
| `GET`   | `/api/admin/bookings`            | `status`, `paymentStatus`, `listingId`, `from`, `to`, `q`, `page`                     |
| `GET`   | `/api/admin/bookings/:id`        | detail + timeline                                                                     |
| `POST`  | `/api/admin/bookings`            | manual booking; `source: MANUAL`, `payment_provider: MANUAL`, immediately `CONFIRMED` |
| `PATCH` | `/api/admin/bookings/:id`        | `{ status }`, `{ notes }`, `{ checkIn, checkOut }` (re-validated)                     |
| `POST`  | `/api/admin/bookings/:id/cancel` | `{ reason, refund: boolean }`                                                         |

### Dashboard & misc

| Method | Path                                    | Returns                                        |
| ------ | --------------------------------------- | ---------------------------------------------- |
| `GET`  | `/api/admin/stats?range=30d`            | KPIs (counts + GMV in paise) + 12-month series |
| `GET`  | `/api/admin/guests?q=`                  | guest list with booking counts                 |
| `GET`  | `/api/admin/audit?entity=&id=`          | audit trail                                    |
| `GET`  | `/api/admin/assistant/conversations?q=` | assistant chat log (admin-only, for QA)        |
| `GET`  | `/api/health`                           | `{ ok, db: true, assistant: true               | false, version }` |

---

## Status Codes

| Code    | Use                                    |
| ------- | -------------------------------------- |
| 200     | OK                                     |
| 201     | Created (booking, listing)             |
| 204     | Deleted                                |
| 400     | Malformed request / invalid signature  |
| 401     | No/invalid session                     |
| 403     | Authenticated but wrong role           |
| 404     | Not found / not published              |
| 409     | `DATE_UNAVAILABLE`, `CONFLICT`         |
| 422     | Validation, `MIN_NIGHTS`, `MAX_GUESTS` |
| 429     | Rate limited                           |
| 500     | `INTERNAL`                             |
| 502/503 | Payment or LLM provider unavailable    |

---

## Rate Limits

| Route                            | Limit                                        |
| -------------------------------- | -------------------------------------------- |
| `POST /api/bookings`             | 5 / 10 min / IP                              |
| `POST /api/bookings/:ref/cancel` | 5 / hour / IP                                |
| `GET /api/listings/:id/price`    | 60 / min / IP                                |
| `POST /api/assistant/chat`       | 20 / 10 min / IP (and 4 tool calls per turn) |
| Auth routes                      | 10 / 15 min / IP                             |

---

## Example: full booking sequence

```http
GET  /api/listings/goa-anjuna-sunlit-2bhk
GET  /api/listings/{id}/availability?from=2026-06-01&to=2026-06-30
POST /api/listings/{id}/price        → total 1500000 paise (₹15,000)
POST /api/bookings                   → 201 { razorpayOrderId, razorpayKeyId, amountPaise }
     ↳ Razorpay Checkout (UPI / card / netbanking)
POST /api/payments/verify            → 200 { status: CONFIRMED }
POST /api/webhooks/razorpay          → payment.captured (idempotent backup)
GET  /api/bookings/RH-7F3K9Q?email=ananya@example.com
```

**Assistant example**

```http
POST /api/assistant/chat
{ "message": "What's the cancellation policy for booking RH-7F3K9Q?",
  "context": { "bookingReference": "RH-7F3K9Q", "email": "ananya@example.com" } }
→ SSE: tool(lookupBooking) → token("Your booking is confirmed…") → done(links[])
```
