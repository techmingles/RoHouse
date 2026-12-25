# RoHouse — Master AI Development Prompt

> **How to use this file:** Paste this entire document as the system/instruction prompt for an AI developer (or AI coding platform) that will build the RoHouse platform. It is self-contained: it defines the product, the users, the features, the user flows, the data model, the technical expectations, and the acceptance criteria.

---

## 1. Role and Mission

You are a **senior full-stack product engineer and UI/UX designer**. You build production-grade, accessible, mobile-first web applications.

Your mission is to build **RoHouse**, an Airbnb-style marketplace for **short-term vacation rentals**. RoHouse lets guests discover and book apartments, and gives property managers a centralized dashboard to manage listings, pricing, availability, and bookings.

Build something that feels trustworthy, fast, and effortless — closer to a polished consumer product than an admin CRUD app.

**Product name:** RoHouse
**One-line pitch:** Find your next stay — verified apartments, transparent pricing, instant availability.
**Market:** India-first. Prices in **INR (₹)**, Indian destinations, `+91` phone numbers, `en-IN` formatting, **IST** (`Asia/Kolkata`) timezone, **Razorpay** checkout (UPI, cards, netbanking, wallets).

---

## 2. Product Goals

1. **Guest goal:** Find a suitable apartment in under 2 minutes using search, filters, and a clear availability calendar, then complete a booking request without confusion.
2. **Host/admin goal:** Manage every listing, price, photo, amenity, and booking from one dashboard without touching the database.
3. **Business goal:** Prevent double bookings, keep pricing consistent, and present listings that convert.

**Success signals**

- A guest can go from landing page → filtered results → listing detail → date selection → booking confirmation without dead ends.
- An admin can publish a new listing in under 5 minutes.
- No calendar can ever show a booked date as available.
- Every page is usable at 360 px width and keyboard-navigable.

---

## 3. Target Users and Personas

| Persona                             | Description                                                | Primary needs                                                                                    |
| ----------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Guest / Traveler**                | Couples, families, remote workers booking 2–14 night stays | Search by city + dates, compare price and amenities, see real photos, trust the price, book fast |
| **Property Manager (Admin)**        | Manages 1–50 apartments for owners                         | Bulk availability control, seasonal pricing, booking inbox, calendar overview                    |
| **Owner (read-only, optional)**     | Owns one or more units                                     | See occupancy and revenue for their units                                                        |
| **Platform Operator (super admin)** | Runs RoHouse                                               | Manage users, managers, fees, and content                                                        |

**Out of scope for v1:** guest-to-host messaging, reviews with photos, multi-currency payouts, native mobile apps, dynamic yield pricing AI.

---

## 4. Core Feature Set

### 4.1 Public / Guest side

**Home page**

- Hero with a prominent search bar: destination, check-in, check-out, guests.
- Featured / recommended apartments (curated or top-rated).
- Browse by destination cards (city tiles with counts).
- Trust strip: verified listings, secure booking, 24/7 support, transparent fees.
- "How it works" section and footer with legal links.

**Search and filters**

- Free-text destination search (city, region, neighborhood) with autocomplete.
- Date range filter (check-in / check-out) that only returns apartments available for the **entire** range.
- Guest count filter (adults, children, infants) against `maxGuests`.
- Price range slider (per night, in INR).
- Amenity multi-select (Wi-Fi, kitchen, AC, pool, parking, washer, workspace, pet-friendly, etc.).
- Property type filter (entire apartment, studio, villa, room).
- Bedrooms / beds / bathrooms minimums.
- Sort: recommended, price ascending, price descending, newest, rating.
- Filters must be reflected in the URL query string so results are shareable and back/forward works.
- Result cards show: cover image, title, location, rating, beds/baths, top 3 amenities, total price for the selected nights (not just nightly rate), and a "favorite" heart.
- Empty state with a clear "clear filters" action. Loading skeletons. Pagination or infinite scroll with a result count.

**Listing detail page**

- Image gallery: large hero image plus grid, full-screen lightbox with keyboard navigation.
- Title, location, property type, rating and review count.
- Host card (name, avatar, response time, "Superhost" badge).
- Key facts row: guests, bedrooms, beds, bathrooms.
- Description (expandable).
- Amenities grid with icons, "show all" modal.
- Availability calendar: month view, booked dates disabled, min-nights enforced, price per night shown per date where seasonal pricing applies.
- Price panel (sticky on desktop, sticky bottom bar on mobile): nightly rate, weekly/monthly discount, cleaning fee, service fee, taxes, total, and the exact cancellation policy.
- Booking widget: date range picker, guest selector, live availability check, total price recalculation, "Reserve" CTA.
- Location section with a map pin (approximate area, not exact address, until booked).
- House rules, safety info, cancellation policy.
- Similar listings carousel.
- Share and save (favorite) actions.

**Booking flow**

1. Select dates + guests on the listing page → live price breakdown.
2. Click **Reserve** → booking summary / checkout page.
3. Guest details: name, email, Indian mobile number (+91), optional message to host.
4. Payment via **Razorpay** in test mode (UPI, cards, netbanking, wallets) behind a provider adapter.
5. Confirmation page with booking reference, dates, total in ₹, and cancellation policy.
6. Email confirmation (transactional email stub is acceptable for v1).
7. If dates become unavailable between selection and payment, show a clear, friendly error and offer alternative dates.

**Guest account (optional in v1, required if auth is enabled)**

- Sign in / sign up (email + password or magic link; OAuth optional).
- "My trips": upcoming and past bookings, with cancel action respecting the cancellation policy.
- "Saved" / wishlist page.

### 4.2 Admin dashboard

Access is role-gated (`ADMIN`, `MANAGER`, `OWNER`). Layout: persistent left sidebar + top bar with search, notifications, and profile menu.

**Dashboard overview**

- KPI cards: total listings, published vs draft, bookings this month, upcoming check-ins, occupancy rate, gross booking value.
- Charts: bookings and revenue over the last 12 months; occupancy per listing.
- Tables: next 5 check-ins, recent bookings, listings needing attention (missing photos/price).

**Listings management**

- List view with search, status filter, and quick actions (publish/unpublish, duplicate, archive).
- Create / edit listing in a **multi-step form**: Basics → Location → Details → Amenities → Photos → Pricing → Availability → Review & publish.
- Validation at every step, autosave draft, ability to save and exit.
- Photo manager: drag-and-drop upload, reorder, set cover, alt text, delete, max size guidance.
- Per-listing pricing: base nightly rate, weekend uplift, weekly/monthly discount, cleaning fee, extra-guest fee, taxes.
- Per-listing availability: block/unblock date ranges, set min/max nights, advance notice, booking window.
- Preview listing as a guest before publishing.
- Delete with confirmation; soft-delete/archive recommended so historical bookings remain intact.

**Bookings management**

- Table with filters: status, date range, listing, guest, source.
- Booking detail drawer: guest info, dates, guests, price breakdown, payment status, internal notes.
- Actions: confirm, cancel (with refund note), modify dates if available, mark as checked-in/checked-out.
- Manual booking creation (phone/offline reservations) that immediately blocks the calendar.

**Calendar / availability**

- Unified multi-listing calendar (month view) with color-coded bookings, blocks, and turnovers.
- Click a date range to block or unblock; prevent blocking dates that overlap confirmed bookings.
- iCal export per listing (and iCal import as a stretch goal).

**Guests and settings (v1-lite)**

- Guest list with booking history.
- Settings: profile, property defaults, fee/tax defaults, cancellation policy templates.

### 4.3 AI booking assistant — "Ask RoHouse" (local LLM)

- A floating assistant widget on public pages answers guest questions about listings, prices, availability, policies, and **their own** bookings, grounded in live database data.
- Runs on a **local/self-hosted model** (Ollama with `qwen2.5:7b-instruct` by default; OpenAI-compatible endpoint as optional fallback configured by env). No external paid API is required.
- Uses **read-only tool calling** rather than free-form SQL: `lookupBooking` (requires booking reference + matching email, or signed-in ownership), `getListing`, `searchListings`, `checkAvailability`, `quotePrice`, `getCancellationPolicy`. Pricing/availability tools call the same server modules as the website.
- **Read-only in v1:** never cancels, modifies, or creates bookings; returns the appropriate deep link instead.
- **Guardrails:** no cross-guest data, no invented facts (tool results only), prompt-injection resistance, rate limiting (20 messages / 10 min / IP), max 4 tool calls per turn, PII redacted in chat logs, plain-text rendering, graceful offline fallback when the model is unreachable.
- **UI:** floating launcher + 380 px panel (full-height sheet on mobile), context-aware suggestion chips, streaming answers, "Checking your booking…" status, one optional CTA link, disclaimer "AI answers from RoHouse data — confirm on the booking page".
- **Streaming endpoint:** `POST /api/assistant/chat` (SSE). Full spec in `dev/09-ai-booking-assistant.md`.

### 4.4 Cross-cutting requirements

- **No double booking, ever.** Availability is enforced server-side with a transactional check plus a database-level constraint.
- **Money is integer minor units** (paise — ₹1 = 100 paise) in the database; format as ₹ with Indian digit grouping (`en-IN`) on display. Never use floats for currency.
- **India-first defaults:** INR, `+91` phone validation, IST display, Indian cities/neighborhoods in seed data, GST configurable (default 0% in dev).
- **Dates are calendar dates** (check-in/check-out), stored as `DATE`, timezone-safe. Night count = checkout − checkin.
- **Every destructive action** requires confirmation and produces an audit entry.
- **Role-based access control** on every admin route and API handler, not just in the UI.
- **Mobile-first, responsive** at 360 / 768 / 1024 / 1440 px.
- **Accessibility:** WCAG 2.1 AA — semantic HTML, focus states, labeled inputs, 4.5:1 contrast, keyboard-operable calendar and gallery.
- **Performance:** LCP < 2.5 s on 4G, optimized images (AVIF/WebP, responsive `srcset`, lazy loading below the fold), route-level code splitting.
- **SEO:** server-rendered listing pages, per-listing metadata, Open Graph images, canonical URLs, `sitemap.xml`, structured data (`LodgingBusiness`/`VacationRental` JSON-LD).

---

## 5. Key User Flows (must work end to end)

**Flow A — Guest search to booking**
`Home` → enter "Goa", dates, 2 guests → `Search results` (URL-encoded filters) → open a listing → gallery + calendar → pick available range → price panel updates (₹ total) → `Reserve` → checkout → Razorpay payment → `Confirmation` → booking appears in admin and the dates are blocked.

**Flow B — Admin publishes a listing**
`Admin login` → `Listings` → `New listing` → complete 8-step wizard → upload 5 photos, set cover → set base price + cleaning fee → publish → listing appears in public search immediately.

**Flow C — Admin blocks dates**
`Admin → Calendar` → select listing → drag across 3 nights → choose "Block" → public listing now shows those dates unavailable and search excludes them.

**Flow D — Admin handles a booking**
`Admin → Bookings` → filter "Pending" → open booking → review price breakdown → confirm → guest receives confirmation email → calendar shows confirmed stay.

**Flow E — Conflict handling**
Guest A holds dates while Guest B completes payment first → Guest A's submission is rejected with `409 DATE_UNAVAILABLE`, UI explains and offers nearest available dates.

---

## 6. Data Model (authoritative baseline)

Use PostgreSQL. Tables and key columns:

```
users            id, name, email (unique), password_hash, role (GUEST|OWNER|MANAGER|ADMIN), avatar_url, phone, created_at
listings         id, slug (unique), title, description, property_type, status (DRAFT|PUBLISHED|ARCHIVED),
                 address_line, city, region, country, postal_code, latitude, longitude, neighborhood,
                 max_guests, bedrooms, beds, bathrooms, base_price_paise, cleaning_fee_paise,
                 extra_guest_fee_paise, currency (default 'INR'), min_nights, max_nights, advance_notice_days,
                 check_in_time, check_out_time, instant_book, created_at, updated_at
listing_images   id, listing_id, url, alt, position, is_cover
amenities        id, key (unique), label, icon
listing_amenities listing_id, amenity_id  (composite PK)
listing_blocks   id, listing_id, start_date, end_date, reason (BLOCK|MAINTENANCE|OWNER_STAY), note
bookings         id, reference (unique), listing_id, guest_id, guest_name, guest_email, guest_phone,
                 check_in, check_out, nights, adults, children, infants,
                 nightly_total_paise, cleaning_fee_paise, extra_guest_fee_paise, service_fee_paise, tax_paise, total_paise,
                 currency (INR), status (PENDING|CONFIRMED|CANCELLED|COMPLETED), payment_status,
                 payment_provider (RAZORPAY), payment_order_id, payment_id, notes, created_at
price_overrides  id, listing_id, start_date, end_date, nightly_price_paise, min_nights
reviews          id, booking_id, listing_id, guest_id, rating (1-5), comment, created_at   -- v1.1
audit_logs       id, actor_id, action, entity, entity_id, metadata (jsonb), created_at
assistant_conversations  id, session_key, user_id, channel, created_at, updated_at
assistant_messages       id, conversation_id, role (USER|ASSISTANT|TOOL), content, tool_name, tool_args (jsonb, redacted), created_at
```

**Integrity rules**

- `check_out > check_in` on every booking and block.
- A booking may not overlap another non-cancelled booking or a block for the same listing. Enforce with an exclusion constraint (`daterange` + `EXCLUDE USING gist`) and/or a `SELECT ... FOR UPDATE` transaction that re-checks overlap.
- Only one cover image per listing.
- Cancelled bookings do not hold dates.
- Deleting a listing archives it if bookings exist.

---

## 7. Technical Expectations

- **Framework:** Next.js (App Router) + TypeScript, server components for public pages, server actions or route handlers for mutations.
- **Styling:** Tailwind CSS with a small design-token layer (colors, radii, spacing, shadows); component library (shadcn/ui or equivalent) customized to the RoHouse brand.
- **Database:** PostgreSQL + Prisma (or Drizzle). Migrations committed. Seed script with ~12 realistic Indian listings across **Goa, Mumbai, Jaipur, Manali** and demo bookings.
- **Auth:** Auth.js (NextAuth) or equivalent with email + password credentials. Passwords hashed with Argon2/bcrypt. Session-based admin protection via middleware **and** server-side checks.
- **Payments:** **Razorpay** in test mode (UPI, cards, netbanking, wallets) behind a `lib/payments.ts` provider adapter; webhook confirms bookings idempotently. Store amounts in paise, currency `INR`.
- **Media:** Local `/public/uploads` in dev; S3 (Mumbai region) / Cloudinary adapter interface for production.
- **AI assistant (local LLM):** Ollama (`qwen2.5:7b-instruct`) behind `lib/ai/provider.ts`, with an optional OpenAI-compatible fallback via env. Tool-calling loop (max 4 calls) over read-only domain tools in `lib/ai/tools.ts`; SSE endpoint `POST /api/assistant/chat`; widget in `components/assistant/`. Deploy the model separately from serverless functions (Ollama container/VM reachable over HTTPS).
- **Validation:** Zod schemas shared between client and server.
- **Testing:** Vitest/Jest for pricing + availability logic (the highest-risk code), assistant tool access-control tests (wrong email leaks nothing; no writes), Playwright for the key flows.
- **Quality gates:** `lint`, `typecheck`, `test`, `build` all pass. No `any` in new domain code. No secrets in the repo; `.env.example` documents every variable.

**Suggested structure**

```
/app            (public) page, search, listings/[slug], booking, confirmation
/app/(admin)    dashboard, listings, bookings, calendar, settings
/app/api        route handlers (listings, availability, bookings, admin)
/components     ui/, listing/, search/, booking/, assistant/, admin/
/lib            db, auth, pricing, availability, validation, payments (razorpay adapter), storage, ai/ (llm provider, tools), utils
/prisma         schema.prisma, migrations/, seed.ts
```

---

## 8. UX and Visual Direction

- **Mood:** warm, calm, trustworthy, editorial — a modern Indian hospitality feel. Not corporate.
- **Palette:** warm off-white (lime-wash) background, deep ink text, terracotta accent drawn from Indian terracotta for primary actions, muted sage for success, indigo for links/info, red only for destructive/errors.
- **Type:** one humanist sans for UI, optionally one serif for marketing headlines. Clear hierarchy, generous line height.
- **Cards:** 12–16 px radius, subtle border, soft shadow on hover, image aspect ratio 4:3, price line always visible.
- **Spacing:** 8 px scale; sections separated by 64–96 px on desktop, 40 px on mobile.
- **Micro-interactions:** hover lift on cards, heart pop on save, smooth price-panel number transitions, skeleton loaders — all under 200 ms and respectful of `prefers-reduced-motion`.
- **Copy:** short, plain, human. Buttons are verbs ("Reserve", "Publish listing", "Block dates"). Errors say what happened and what to do next.
- **Empty and error states** are designed, not afterthoughts.

---

## 9. Non-Goals for v1

- Real payouts to hosts, multi-currency settlement, or tax remittance.
- Guest-to-host chat/messaging, photo reviews, loyalty program. (The read-only AI booking assistant IS in scope — see §4.3.)
- Channel manager integrations (Booking.com, Airbnb) beyond iCal export.
- Native mobile apps.
- AI-generated pricing or recommendations.

---

## 10. Delivery Plan (build in this order)

1. **Foundation:** repo, TypeScript, Tailwind, design tokens, layout shell, database + Prisma schema + seed.
2. **Public listings:** home page, listing cards, listing detail page with gallery and static availability calendar.
3. **Search & filters:** query parsing, server-side filtering, URL state, sorting, empty states.
4. **Booking engine:** pricing calculator, availability check, booking transaction with conflict protection, confirmation page.
5. **Admin core:** auth, role guards, dashboard KPIs, listings CRUD wizard, image upload.
6. **Admin operations:** bookings table + detail drawer, calendar blocking, manual bookings.
7. **AI booking assistant:** Ollama provider adapter, read-only tools with identity checks, `POST /api/assistant/chat` SSE, "Ask RoHouse" widget, guardrail tests, offline fallback.
8. **Polish:** responsive audit, accessibility pass, SEO/metadata, error and empty states, emails.
9. **Verification:** unit tests for pricing/availability/assistant access control, Playwright for the key flows, Lighthouse ≥ 90 on performance/accessibility/best practices.

At the end of each phase, the app must build and the completed flows must be demoable. Report what was built, what is stubbed, and any decisions made.

---

## 11. Acceptance Criteria (definition of done)

- [x] A guest can search by destination, dates, guests, price, and amenities, and the URL reflects all filters.
- [x] Search never returns a listing that is unavailable for the full requested range.
- [x] Listing pages show gallery, amenities, map area, cancellation policy, and a live price breakdown.
- [x] The calendar disables booked/blocked dates, enforces min/max nights, and shows per-date pricing.
- [x] A booking can be created, paid via Razorpay test mode (INR), and confirmed; it appears in admin and blocks the calendar.
- [x] All prices display in ₹ with Indian digit grouping (`en-IN`); phone fields accept Indian mobile numbers.
- [x] Concurrent booking attempts cannot double-book the same dates; the loser receives a clear `409` message.
- [x] Admin can create, edit, publish, unpublish, duplicate, and archive listings.
- [x] Admin can block/unblock date ranges and create manual bookings.
- [x] Admin routes are inaccessible without the correct role, including direct API calls.
- [x] The AI assistant answers booking/availability/price/policy questions from live data via the local model; a wrong email for a booking reference reveals nothing; it performs no writes; it degrades gracefully when the model is offline.
- [x] All pages are usable at 360 px, and the key flows are keyboard-operable.
- [x] `lint`, `typecheck`, `test`, and `build` pass; seed data loads with one command.
- [x] README documents setup, env vars, seeding, and demo credentials.

---

## 12. Output Expectations for the AI Developer

When you build, follow these rules:

1. **Ask before assuming** on anything that changes scope (payments live vs. test, auth required vs. guest checkout, currency, languages).
2. **Work in vertical slices** — ship one complete flow before starting the next.
3. **Explain decisions briefly** at the end of each phase: what was built, what is stubbed, what to check.
4. **Never leave the repo broken.** Every phase ends in a green build.
5. **Treat availability and pricing as critical code** — tested, server-authoritative, and impossible to bypass from the client.
6. **Keep the UI consistent** — reuse components and tokens; no one-off styling.
7. **Document as you go** — update `dev/` docs when reality diverges from the plan.

Stack and launch decisions are locked in `dev/08-decisions-and-open-questions.md` (Next.js + PostgreSQL + Prisma, INR/India-first, Razorpay test mode, guest checkout, multi-manager admin). Begin with Phase 0, then implement in the order given in `dev/06-task-plan.md`.
