# 01 — Product Specification

## 1. Vision

**RoHouse** is a curated short-term rental marketplace. Guests get a calm, transparent booking experience. Property managers get one console for listings, calendars, pricing, and bookings.

**Positioning:** a smaller, warmer, India-first alternative to Airbnb — stricter on listing quality, UPI-friendly, and transparent about the total in rupees. Every listing is verified by the operator; no duplicate junk, no surprise fees.

**Tagline:** _Find your next stay._

**Launch market:** India — Goa, Mumbai, Jaipur, Manali. Prices in **INR (₹)**, timezone **IST**, English (`en-IN`).

---

## 2. Personas

### P1 — Guest (primary)

- 25–45, books 2–14 nights, 60% mobile.
- Decides on: photos, location, total price, availability, cancellation policy.
- Frustrations: hidden fees, dates that look free but aren't, slow galleries, forms that lose state.

### P2 — Property Manager / Admin (primary)

- Manages 1–50 units, often on behalf of owners.
- Works in bursts: morning check-ins, price updates before high season, blocking dates for maintenance.
- Needs: fast bulk actions, a calendar that never lies, a clear booking inbox.

### P3 — Owner (secondary, read-only)

- Wants occupancy and revenue per unit. v1 can be a filtered read-only admin view.

### P4 — Platform Operator (internal)

- Manages managers, fee defaults, and content. Can be seeded manually in v1.

---

## 3. Scope

### In scope (v1)

- Public marketing home page
- Search with destination, dates, guests, price, amenities, property type, rooms, sorting
- Listing detail with gallery, amenities, map area, availability calendar, live price panel
- Booking flow with availability validation and Razorpay test-mode payment (UPI, cards, netbanking)
- Guest booking confirmation + lookup by reference
- Admin auth + role gating
- Admin dashboard KPIs
- Listings CRUD with multi-step wizard and image upload
- Bookings management (list, detail, confirm, cancel, manual create)
- Availability management (block/unblock ranges, per-listing calendar)
- Transactional email stubs (confirmation, cancellation)
- **"Ask RoHouse" AI booking assistant** — local self-hosted LLM (Ollama) answering guest questions from live booking/listing/availability/pricing data via read-only tools (see `09-ai-booking-assistant.md`)

### Out of scope (v1)

- Live payouts, refunds automation, tax remittance
- Messaging, reviews with photos, wishlists sharing
- Channel manager sync (iCal export only)
- Multi-language, multi-currency settlement
- Native apps
- Dynamic/AI pricing

### Deferred to v1.1+

- Reviews and ratings aggregation
- Saved searches + price alerts
- iCal import
- Owner payout reports
- Promo codes and gift cards

---

## 4. Feature Detail

### 4.1 Home

| Element           | Behavior                                                                  |
| ----------------- | ------------------------------------------------------------------------- |
| Hero search bar   | Destination autocomplete, date range, guest stepper. Submits to `/search` |
| Featured listings | 6–8 published listings, admin-curated via `is_featured` flag              |
| Destination tiles | Cities with ≥1 published listing + count                                  |
| Trust strip       | 4 static value props                                                      |
| How it works      | 3 steps, static                                                           |
| Footer            | About, contact, terms, privacy, cancellation policy                       |

### 4.2 Search results

- Route: `/search?destination=&checkIn=&checkOut=&adults=&children=&infants=&minPrice=&maxPrice=&amenities=&type=&bedrooms=&sort=&page=`
- **Server-side filtering.** Availability is computed, never trusted from the client.
- Result header: "24 stays in Goa · 12–17 Jun · 2 guests" with inline editable chips.
- Card: cover image (4:3), heart, title, city, rating badge, "2 beds · 1 bath · 4 guests", top amenities, **total for stay** and nightly average.
- Desktop: filter sidebar (sticky). Mobile: "Filters" button → full-screen sheet, sticky "Show N stays" button.
- Sort dropdown; pagination (24/page) with count.
- Loading: skeleton grid. Empty: illustration + suggestions + clear filters.
- If dates are missing, show nightly price and "Add dates for total".

### 4.3 Listing detail

Sections in order: gallery → title/meta → host card → facts → description → amenities → calendar → location → rules/policy → similar listings.

- **Gallery:** 1 hero + 4 thumbnails desktop; swipeable carousel mobile; lightbox with arrows, ESC, focus trap.
- **Calendar:** 2 months desktop / 1 month mobile, month nav, past dates disabled, booked/blocked struck through, min-nights enforced with helper text ("3-night minimum"), per-date price tooltip when overrides exist.
- **Price panel:** nightly × nights, discounts, cleaning, extra-guest fee, service fee (default 12%), taxes (default 0%, configurable), total; "You won't be charged yet"; cancellation policy summary.
- **Booking:** Reserve → `/book/[listingId]?checkIn=&checkOut=&adults=...`.
- **Availability recheck** on page load and on every date change via `GET /api/listings/:id/availability`.

### 4.4 Checkout

- Left: trip summary (listing thumb, dates, guests, nights), guest details form, policy acknowledgment checkbox.
- Right: sticky price breakdown + "Confirm and pay".
- Guest checkout allowed (email required). If signed in, prefill.
- On submit: `POST /api/bookings` → server re-validates availability → creates `PENDING` booking → creates **Razorpay Order** → opens Razorpay Checkout (UPI / cards / netbanking / wallets) → webhook/checkout handler verifies signature.
- Payment success → webhook confirms → `/booking/[reference]` confirmation.
- Abandoned checkout → booking stays `PENDING` and **expires after 15 minutes** (cron or on-read expiry) so dates are released.

### 4.5 Confirmation & lookup

- `/booking/[reference]` shows status, dates, guests, price breakdown, address (only if confirmed), cancellation policy, "Add to calendar" (.ics), print.
- `/trips/lookup` — email + reference lookup for guests without accounts.

### 4.6 Admin

**Layout:** sidebar (Dashboard, Listings, Bookings, Calendar, Guests, Settings) + topbar (global search, notifications, avatar).

**Dashboard**

- KPI cards: published listings, bookings this month, upcoming check-ins (7 days), occupancy next 30 days, gross booking value this month.
- Bar chart: bookings per month (12 months). Line: revenue.
- Tables: upcoming check-ins, recent bookings, listings missing photos or price.

**Listings**

- Table: cover, title, city, status, base price, bookings count, updated at, actions (edit, duplicate, publish/unpublish, archive).
- Filters: status, city, search.
- Wizard steps: 1 Basics · 2 Location · 3 Details · 4 Amenities · 5 Photos · 6 Pricing · 7 Availability · 8 Review.
- Draft autosave every 20 s and on step change.
- Publish validation: title, city, ≥3 photos, base price > 0, max guests > 0, description ≥ 80 chars.
- Preview mode renders the public page with a "Draft preview" banner.

**Bookings**

- Table: reference, guest, listing, dates, nights, total, status, payment, created.
- Filters: status, payment, listing, date range, search.
- Detail drawer: full breakdown, guest contact, notes, timeline (created → paid → confirmed), actions.
- Cancel → modal with refund policy hint and reason; sets `CANCELLED`, frees dates, logs audit.
- Manual booking → same form as checkout but no payment; immediately `CONFIRMED` and blocks dates.

**Calendar**

- Month grid, rows = listings (or single listing mode), columns = days.
- Colors: confirmed (solid), pending (striped), blocked (grey), available (empty).
- Drag-select range → popover: Block / Unblock / New booking / View booking.
- Prevent blocking over confirmed bookings; show conflict toast.
- Export `.ics` per listing.

**Settings**

- Profile, default fees/taxes, default cancellation policies, notification email, timezone, currency.

### 4.7 Notifications

- Email on booking created (guest + admin), confirmed, cancelled.
- Dev: log to console + write to `dev-mail/` or use Resend test key. Template engine: React Email or simple HTML strings.

### 4.8 Ask RoHouse — AI booking assistant (local LLM)

- Floating widget on public pages; answers questions about listings, prices (₹), availability, policies, and the user's **own** booking.
- Runs on a **local model** (Ollama + `qwen2.5:7b-instruct` by default; OpenAI-compatible fallback via env) — no per-message API cost.
- **Checks the database through read-only tools**, not guesswork: `lookupBooking` (requires reference + matching email or signed-in ownership), `getListing`, `searchListings`, `checkAvailability`, `quotePrice`, `getCancellationPolicy`.
- v1 is **read-only**: it cannot cancel, modify, or create bookings — it returns the right link instead.
- Never reveals another guest's data, never exposes PII in logs; rate-limited; graceful fallback when the model is offline.
- Full spec: `09-ai-booking-assistant.md`.

---

## 5. Business Rules

### Pricing

```
nights           = checkout - checkin (in days)
nightlySum       = Σ price(date) for each night, where price(date) = override ?? base_price
weeklyDiscount   = if nights >= 7 then nightlySum * weekly_discount_pct
monthlyDiscount  = if nights >= 28 then nightlySum * monthly_discount_pct
extraGuestFee    = max(0, adults + children - included_guests) * extra_guest_fee_paise * nights
subtotal         = nightlySum - discounts + extraGuestFee
cleaningFee      = listing.cleaning_fee_paise
serviceFee       = round(subtotal * service_fee_pct)   // default 12%
taxes            = round((subtotal + cleaningFee + serviceFee) * tax_pct) // default 0%
total            = subtotal + cleaningFee + serviceFee + taxes
```

- All money in **integer paise** (₹1 = 100 paise). Round half-up at the final step of each computed fee.
- Currency **INR** (`₹`); formatting via `Intl.NumberFormat('en-IN')` gives Indian digit grouping (`₹1,25,000`, not `₹125,000`). Single currency in v1 — no conversion code.
- Reference example: ₹2,500 × 5 nights = ₹12,500; cleaning ₹1,000; service 12% = ₹1,500; tax 0% → total **₹15,000** (`1250000 + 100000 + 150000 = 1500000` paise).
- Discounts never stack: the larger applicable one wins.

### Availability

A listing is available for `[checkIn, checkOut)` iff:

1. `checkOut > checkIn`.
2. `nights >= min_nights` and `nights <= max_nights`.
3. `checkIn >= today + advance_notice_days`.
4. No `CONFIRMED`/`PENDING`(non-expired) booking overlaps `[checkIn, checkOut)`.
5. No `listing_blocks` row overlaps `[checkIn, checkOut)`.
6. `adults + children <= max_guests` (infants excluded).

Overlap test: `existing.start < requested.end AND existing.end > requested.start` (half-open ranges, so checkout day can be another guest's check-in day).

### Booking lifecycle

```
PENDING ──paid──> CONFIRMED ──checkout passed──> COMPLETED
   │                   │
   └──expired/cancel──> CANCELLED <──cancel────────┘
```

- `PENDING` holds dates for 15 minutes.
- `CANCELLED` never holds dates.
- Cancellation policy templates: Flexible (full refund ≥24 h), Moderate (≥5 days), Strict (≥14 days, 50% after).
- Refunds are recorded as intent only in v1 (executed manually in the Razorpay dashboard).
- GST (India): default `tax_pct = 0` in dev. Before launch, configure the applicable slab (short-term accommodation GST varies by tariff and entity type) via the settings model. This is a launch blocker, tracked in `08-decisions-and-open-questions.md`.
- Payments: Razorpay (UPI, cards, netbanking, wallets) behind `lib/payments.ts`. Booking is only `CONFIRMED` after server-side payment signature verification / webhook.

### Roles

| Capability                       | GUEST | OWNER | MANAGER | ADMIN |
| -------------------------------- | ----- | ----- | ------- | ----- |
| Browse/search/book               | ✅    | ✅    | ✅      | ✅    |
| View own bookings                | ✅    | ✅    | ✅      | ✅    |
| View assigned listings' bookings | —     | ✅    | ✅      | ✅    |
| Create/edit listings             | —     | —     | ✅      | ✅    |
| Publish/archive listings         | —     | —     | ✅      | ✅    |
| Block dates                      | —     | —     | ✅      | ✅    |
| Manage users/settings            | —     | —     | —       | ✅    |

---

## 6. User Stories (acceptance-level)

**Guest**

- As a guest, I can search "Goa, 12–17 Jun, 2 guests" and see only apartments free for all 5 nights.
- As a guest, I can filter by price ≤ ₹3,000/night and Wi-Fi + kitchen and see the count update.
- As a guest, I can pay with UPI, a card, or netbanking through Razorpay and see my total in ₹.
- As a guest, I can open a listing and see which exact nights are unavailable.
- As a guest, I can see the full total (fees included) before I pay.
- As a guest, I get a clear message if my dates get taken while I check out.
- As a guest, I can view my booking by reference without creating an account.

**Admin**

- As an admin, I can create a listing, upload photos, set pricing, and publish it in one session.
- As an admin, I can see all bookings for next week and confirm the pending ones.
- As an admin, I can block 3 nights for maintenance and the public calendar updates immediately.
- As an admin, I can create a phone booking and it blocks the dates.
- As an admin, I cannot accidentally double-book a unit.
- As an admin, I can archive a listing without losing its booking history.

---

## 7. Success Metrics (post-launch)

- Search → listing-detail CTR ≥ 35%
- Listing detail → checkout start ≥ 8%
- Checkout completion ≥ 60%
- Zero double bookings
- Admin time to publish a listing < 5 min
- Lighthouse: Performance ≥ 90, Accessibility ≥ 95 on home + listing
