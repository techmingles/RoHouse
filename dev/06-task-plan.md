# 06 — Task Plan & Milestones

**Rule:** each phase ends with `lint`, `typecheck`, `test`, `build` green and a short demo note. No phase starts before the previous one is demoable.

Estimates assume one focused developer. Multiply by ~1.6 if learning the stack concurrently.

---

## Phase 0 — Project Setup (0.5–1 day) ✅ DONE

- [x] `create-next-app` with TypeScript, Tailwind, App Router, `src/` off, alias `@/*` (Next 16.5.3, React 19.3, Tailwind v4)
- [x] Strict TS config (`noUncheckedIndexedAccess`, `noImplicitOverride`)
- [x] ESLint + Prettier (`prettier-plugin-tailwindcss`) + `lint-staged` + Husky (`prepare` script; run `git init`/`npx husky init` once git is installed)
- [x] Install: prisma@7, zod, react-hook-form, date-fns, lucide-react, shadcn/ui (radix-nova preset + 23 primitives), recharts, next-auth v5 beta, razorpay, vitest, playwright
- [x] Design tokens in `globals.css` + Tailwind theme extension (terracotta/lime-wash palette, radii, shadow-card, dark tokens)
- [x] Base fonts via `next/font` (Inter + Instrument Serif)
- [x] `lib/utils.ts` (`cn`, `formatINR`, `rupeesToPaise`, `formatDateIST`, `formatDateRangeIST`, `formatDateTimeIST`, `formatTimeLabel`, `nightsBetween`, `isValidIsoDate`, `normalizeIndianPhone`, `formatIndianPhone`) + 19 unit tests
- [x] Timezone default `Asia/Kolkata`; `en-IN` number/date formatting helpers; `lib/constants.ts` with India-first constants
- [x] `.env.example`, `.gitignore` (keeps `.env.example`), `README.md`, `docker-compose.yml` (Postgres 16), `vitest.config.mts`
- [x] `next.config.ts` security headers + image remote patterns (Unsplash, Cloudinary, S3 ap-south-1)
- [x] Branded placeholder home page using real tokens/fonts/₹ formatting

**Verification:** `npm run lint` ✓ · `npm run typecheck` ✓ · `npm run test` (19/19) ✓ · `npm run build` ✓ (static `/`)

**Notes for Phase 1:** Next 16 `cacheComponents` is enabled — avoid `new Date()` in server components outside `"use cache"`/client. Prisma 7 is installed (`prisma@7.10.1`); check `node_modules/prisma` docs for `prisma.config.ts` conventions before migrating. Docker daemon was not running on the dev machine — start Docker Desktop before `docker compose up -d db` (or use a local Postgres).

---

## Phase 1 — Data Layer (1–2 days) ✅ DONE

- [x] PostgreSQL running locally (Docker compose file included) — Docker Desktop was unavailable on the dev machine, so verification ran against a temporary embedded PostgreSQL 16.16 on `localhost:5432` (UTF-8 cluster); `docker compose up -d db` remains the normal local path
- [x] `schema.prisma` with all models from `03-database-schema.md` (Prisma 7, client generated to `lib/generated/prisma`)
- [x] Initial migration created and applied — generated offline with `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` → `20261219000000_init`, applied with `npm run db:deploy`
- [x] Hand-written migration: `btree_gist`, `bookings_no_overlap`, `blocks_no_overlap`, `one_cover_per_listing` (+ CHECK constraints on listings, overrides, blocks, bookings, reviews) → `20261219000001_constraints`
- [x] `lib/db.ts` singleton (Prisma 7 + `@prisma/adapter-pg`)
- [x] `prisma/seed.ts`: 5 users, 16 amenities, 14 listings (12 published + 2 drafts), 76 images, 127 listing-amenity links, 3 price overrides, 2 maintenance blocks, 21 bookings (CONFIRMED/PENDING/CANCELLED/COMPLETED + 1 manual)
- [x] `npm run db:seed` documented; demo credentials printed; re-running produces identical counts (idempotent; verified twice)
- [x] `lib/pricing.ts` + `lib/availability.ts` pure functions; `lib/password.ts` uses Node built-in scrypt (no native Argon2 dependency)
- [x] Unit tests: 76 passing across `utils` (19), `pricing` (25), `availability` (26), `password` (6); pricing + availability at 100% lines/branches

**Done when:** seed runs idempotently; 25+ pricing/availability tests pass; overlapping booking insert is rejected by the DB.
**Verified:** `db:deploy` applied both migrations; `db:seed` ×2 left 5/16/14/76/21/2 rows; DB backstop tests confirmed `bookings_no_overlap` (23P01) rejects overlapping CONFIRMED and PENDING rows while allowing adjacent and CANCELLED rows, `blocks_no_overlap` rejects overlapping blocks, `one_cover_per_listing` rejects a second cover, and CHECK constraints reject bad totals, bad night counts, non-INR currency, negative prices, >50% discounts, reversed dates, zero guests and duplicate references. `lint` / `typecheck` / `test` / `format:check` / `build` all green.

---

## Phase 2 — Public Shell & Listings (3–4 days) ✅ DONE

- [x] Root layout, header (desktop + mobile menu), footer — route groups `(marketing)` (transparent overlay header over the home hero) and `(public)` (sticky solid header); `SiteHeader` with desktop nav + full-screen mobile menu, shared `SiteFooter`
- [x] Home page: hero, `SearchBar`, featured grid, destination tiles, trust strip, how-it-works — components read cached Prisma data (`use cache` + `cacheTag("listings")`); `SearchBar` navigates to `/search?...` (page lands in Phase 3)
- [x] `ListingCard` + `ListingGrid` + skeletons — `components/listing/*`; shared `formatINR` (₹, en-IN grouping), rating, wishlist save toggle (local state until auth), responsive 1/2/3/4-column grid
- [x] `GET /api/listings` + `GET /api/listings/:slug` — plus `GET /api/listings/:id/availability`; zod-validated query params → 422 `VALIDATION_ERROR` with field paths, 404 `NOT_FOUND`, JSON envelope per `04-api-spec.md`; search engine in `lib/search-listings.ts` reused by Phase 3
- [x] Listing detail: gallery + lightbox, title/meta, host card, facts, description, amenities — `/listings/[slug]`: `ListingGallery` (hero + 4 thumbs, lightbox with arrow/ESC keys, focus trap, `aria-live` counter, mobile swipe), `HostCard`, facts strip, `AmenityGrid` (`AmenityIcon` map), rules + cancellation policy, location placeholder, similar stays
- [x] `AvailabilityCalendar` (read-only) fed by availability endpoint — `components/booking/availability-calendar.tsx`: month grid with available/booked/blocked/past/advance-notice states, nightly ₹ prices + override badges, keyboard roving tabindex (arrows/Home/End/PageUp/PageDown), prev/next month with min/max-night selection hints, shared `BookingProvider` selection state
- [x] `PricePanel` (static totals for a selected range) — `components/booking/price-panel.tsx` computes client-side totals via the shared pure `lib/pricing.ts` (nightly, cleaning fee, extra-guest fee, weekly/monthly discount, service fee, GST, total, savings); mobile keeps the panel stacked below the main column plus a fixed `MobileReserveBar`; Reserve deep-links to `/book/[id]?checkIn=&checkOut=&adults=` (Phase 4)
- [x] SEO: metadata per listing, OG image route, JSON-LD, sitemap, robots — `generateMetadata` (title, description, canonical, OpenGraph, Twitter), dynamic 1200×630 branded PNG via `opengraph-image.tsx` + `twitter-image.tsx` (text-only `ImageResponse` in `lib/og-image.tsx`), JSON-LD `@graph` (`BreadcrumbList` + `VacationRental` with address/place/rating/offer), `app/sitemap.ts` (home, `/search`, published listings with `lastModified`), `app/robots.ts` (disallows `/admin/`, `/api/`, `/book/`, `/booking/`, `/trips/`, `/auth/`)
- [x] 404 / error boundaries — `app/not-found.tsx` (unknown routes, full chrome, HTTP 404), `app/(public)/not-found.tsx` (inside public shell), `app/error.tsx`, `app/(public)/error.tsx`, `app/global-error.tsx` (own `<html>/<body>`); shared `NotFoundContent` + `ErrorState` using Next 16 `retry()` prop

**Done when:** home + detail render from seed data; gallery and calendar work with keyboard; Lighthouse ≥ 90 perf on detail.

**Verified:** `npm run lint` ✓ (0 problems) · `npm run typecheck` ✓ · `npm run test` (76/76) ✓ · `npm run format:check` ✓ · `npm run build` ✓ — 20 static pages including 12 prerendered `/listings/[slug]` pages, dynamic OG/Twitter image routes, `/robots.txt`, `/sitemap.xml`. Smoke-tested against `next start` on seed data (`jaipur-amer-road-heritage-courtyard-home`): `/` 200; `/api/listings`, `/api/listings?destination=Goa&adults=2`, `/api/listings/:slug` 200 with expected totals; availability for 15 days returned min 2 / max 30 / notice 2 nights with the seeded advance-notice days flagged; invalid query → 422 with field paths; unknown slug → 404 JSON; detail HTML has correct `<title>`, canonical, OG/Twitter meta (OG image fetches 200 `image/png`), parseable JSON-LD, `#availability`, header and footer; `/seo-unknown-route` → HTTP 404 with full 404 UI + header/footer.

**Notes for Phase 3:** Next 16 Cache Components is on — `params` is a Promise, DB reads are cached (`use cache` + `cacheLife`/`cacheTag("listings")`) or streamed inside `<Suspense>`. Streamed `notFound()` from `/listings/[slug]` returns HTTP 200 with the 404 UI and Next's injected `<meta name="robots" content="noindex">` (documented Cache Components behavior); unknown non-listing routes return real 404. The detail page prerenders its shell + 12 static slug pages and streams the rest of the listing content. Mobile detail uses the stacked `PricePanel` + fixed `MobileReserveBar` (full-screen booking `Sheet` deferred to the booking-engine phase). `lib/search-listings.ts` already implements destination/dates/guests/price/amenities/type/bedrooms filtering, sorting and pagination — Phase 3's `/search` page and filter UI should call it directly. Links in the header/footer/home that point at later phases (`/search`, `/how-it-works`, `/book/[id]`, `/admin/...`, `/auth/...`) currently 404 until those phases land. The temporary embedded PostgreSQL 16 cluster (`localhost:5432`, UTF-8) was used for verification; the build needs the DB reachable because it prerenders listings and the sitemap.

---

## Phase 3 — Search & Filters (2–3 days) ✅ DONE

- [x] `SearchBar` wired to `/search` with URL params — `components/search/search-bar.tsx` (client): destination datalist, date pair, guests popover (`GuestStepper`), inline validation (missing check-out / check-out ≤ check-in), submits via `router.push` to `/search?...`. On the results page it is prefilled from the URL and carries filter/sort/perPage params (`preserveParams`) over when the guest edits their search; it remounts when URL search criteria change
- [x] Filter sidebar (desktop) + `FilterSheet` (mobile), one shared form — `components/search/filters-panel.tsx`: sticky `FilterSidebar` (`hidden lg:block`) and `MobileFilters` (Radix `Sheet` behind a "Filters / Filters (N)" pill) both render the same `components/search/filter-form.tsx` — price range slider + ₹ min/max inputs (bounds from cached `getSearchFacets`), property-type toggles, bedroom/bathroom `Any/1+/2+/3+/4+` selectors, amenity chips (`aria-pressed`), Clear, and explicit apply (desktop "Apply filters", disabled while clean) or live count (mobile "Show N stays" via debounced `/api/listings?...&perPage=1`). Inputs use `sidebar-` / `sheet-` id prefixes; parents key on the canonical query so drafts re-sync after back/forward, chip removal or Clear
- [x] Server-side filtering: destination, dates, guests, price, amenities, type, bedrooms — `app/(public)/search/search-content.tsx` awaits `searchParams`, parses with the API's `listingSearchSchema` (`lib/search-params.ts` → `parseSearchQuery`), then `Promise.all([searchListings(query), getSearchFacets()])`; dates/guests filter availability (min/max nights, advance notice, bookings, blocks, overrides) in `lib/search-listings.ts`; price params are ₹/night on the URL and converted to paise in the query; `await io()` marks the uncached query as dynamic so Partial Prefetching never hits sync IO during runtime prerender
- [x] Sorting + pagination + result count — Radix `Select` (`components/search/sort-select.tsx`: Recommended, Price low→high / high→low, Newest, Top rated) writes `sort` and resets to page 1; server-rendered `<Link>` pagination (`components/search/search-pagination.tsx`, `getPageTokens` with ellipsis + neighbour fill, prev/next, `aria-current="page"`, `perPage` preserved); heading "N stays [in X]", summary line (dates · nights · guests, or "Add dates for live totals"), cards show "₹X total for N nights" + nightly average, pagination line "Showing 6–10 of 12 stays · Page 2 of 3"
- [x] URL state sync (shareable, back/forward, clear-all) — URL is the single source of truth; `buildSearchParams` / `buildSearchHref` (`lib/search-params.ts`) emit a canonical query (fixed param order; defaults omitted; amenities/type sorted and de-duped; uppercase types; `URLSearchParams`-encoded CSV), so equivalent searches share one URL; active criteria render as removable `<Link>` chips (`getSearchChips`) plus "Clear all" → `/search`; chip removal and Clear reset to page 1; browser back/forward re-render from the URL
- [x] Empty, loading, and error states — `/search` is a Partial Prerender route (`page.tsx` static header + `<Suspense fallback={<SearchResultsSkeleton />}>`); invalid URL values render an inline `SearchQueryError` panel (HTTP 200, per-field issues, "Start a fresh search" / "Back to home"); out-of-range page renders `PageOutOfRange` ("Back to page 1" keeping criteria); zero results renders `SearchEmptyState` with up to four one-click relaxations (`getEmptyStateActions`), "Clear all filters" when chips are active, and popular-destination links from `LAUNCH_CITIES`; count heading is `aria-live="polite"`
- [x] Query performance check with `EXPLAIN ANALYZE`; add indexes if needed — migration `20261221000000_search_indexes` adds `listings(status, base_price_paise)`, `(status, property_type)`, `(status, bedrooms)`, `(status, bathrooms)`, `(status, max_guests)`, `(status, created_at DESC)` and `listing_amenities(amenity_id, listing_id)` (all predicates are scoped to `status = 'PUBLISHED'`; amenity filters compile to `EXISTS` subqueries). `EXPLAIN ANALYZE` on the 14-row seed still picks seq scans (planner cost), so the check was re-run with `enable_seqscan = off` to confirm the index paths: price/type/rooms → `listings_status_base_price_paise_idx` (incremental sort presorted on price); newest sort → `listings_status_created_at_idx`; amenity `EXISTS` → index-only scan on `listing_amenities_amenity_id_listing_id_idx`; facet min/max → `listings_status_created_at_idx`; all sub-millisecond. Destination `contains` ILIKE is not btree-indexable — `pg_trgm` GIN is the post-v1 scale option

**Done when:** "Goa, 12–17 Jun, 2 guests, ≤ ₹3,000, wifi+kitchen" returns only fully-available listings, and the URL reproduces it exactly.

**Verified:** `npm run lint` ✓ (0 problems) · `npm run typecheck` ✓ · `npm run test` (123/123, incl. 47 new tests in `tests/unit/search-params.test.ts`) ✓ · `npm run format:check` ✓ · `npm run build` ✓ — 21/21 pages generated; `/search` is ◐ Partial Prerender (static header + skeleton shell, streamed results). `next start` smoke script (28 checks): default `/search` 200 with 12 published stays (drafts excluded) and facet bounds ₹1,200–₹18,000; done-when URL (raw CSV, canonical `%2C`, and reordered/repeated params) returns only `goa-panjim-riverside-studio` ("1 stay in Goa", "12–17 Jun 2027 · 5 nights · 2 guests", total for 5 nights, chips + removal hrefs, "Filters (3)"); `GET /api/listings` matches (`total: 1`, `available: true`, `nights: 5`); `destination=Goa` → 4; `maxPrice=3000&amenities=wifi,kitchen` → 2 (Panjim + Manali Aleo); `type=VILLA` → 2; `bedrooms=3` → 4; `bathrooms=3` → 2; price asc/desc ordering; 10–12 Jan 2027 → 11 (excludes booked Assagao), +3 adults → 9; `maxPrice=1000` and `destination=Atlantis` → empty state (relaxations, popular cities); pagination `perPage=5` pages 2/3 match the API slice ("Showing 6–10 of 12 stays · Page 2 of 3", prev/next, `aria-current`); `page=99` → out-of-range panel with criteria-preserving back link; invalid date order / missing check-out / bad type / bad sort / inverted price → query-error panel with field paths; blank params → defaults; repeated destination takes first; home hero still renders. In-app browser (1000 px → mobile layout): Filters sheet opens with "Show 12 stays"; max price ₹3,000 → "Show 3 stays"; Wi-Fi + Kitchen → "Show 2 stays"; submit → `?maxPrice=3000&amenities=kitchen%2Cwifi`, 2 cards, 3 chips + Clear all, pill "Filters (3)"; back → 12 stays; forward → filtered state; removing Kitchen chip → `?maxPrice=3000&amenities=wifi` (3 stays, pill "Filters (2)"); sort → `sort=price_asc` (Manali Aleo first); Clear all → `/search`; search-bar flow (Goa, 12–17 Jun 2027, 2 guests) → `?destination=Goa&checkIn=2027-06-12&checkOut=2027-06-17&adults=2` (4 stays, prefilled bar), then sheet filters reach the exact canonical done-when URL (`?destination=Goa&checkIn=2027-06-12&checkOut=2027-06-17&adults=2&maxPrice=3000&amenities=kitchen%2Cwifi`, 1 stay, ₹13,890 total for 5 nights); search-bar validation messages shown without navigating; sheet Clear drops filters and keeps search criteria; zero browser console errors and `next start` log clean (0 errors).

**Notes for Phase 4:** `searchListings()` in `lib/search-listings.ts` starts with `await io()` (from `next/cache`) — keep that when refactoring/reusing it: with `partialPrefetching: true` the `searchParams` promise can resolve during runtime prerendering, and Prisma's `crypto.randomUUID()` / the dated path's `new Date()` would otherwise log prerender errors even inside `<Suspense>`. Any new page that awaits `searchParams`/`params` and then does sync IO (time, random, Prisma) should call `await io()` first. Use `buildSearchHref` / `buildSearchParams` (`lib/search-params.ts`) for any link that must preserve active search criteria, and `parseSearchQuery` to validate URLs with the same schema as `/api/listings`. The search index migration is committed and applied (`npm run db:deploy` now runs 3 migrations: `init`, constraints, search indexes). `/book/[id]` and `/book/[listingId]` are still 404 — Phase 4 lands the booking engine, `POST /api/listings/:id/price`, `POST /api/bookings`, Razorpay adapter + test checkout, webhooks, and `.ics`. The availability calendar/price panel already share `lib/pricing.ts` (`calculatePrice`, `buildNightlyPrices`) and `lib/availability.ts`; reuse them server-side so the live price endpoint and booking total match what `/search` shows. Phase 3 verification used the temporary embedded PostgreSQL 16 cluster on `localhost:5432` (the build prerenders listings/sitemap and needs the DB reachable).

---

## Phase 4 — Booking Engine (3–4 days) ✅ DONE

- [x] `DateRangePicker` with disabled days, min-nights, price tooltips — `components/booking/date-range-picker.tsx`: range calendar for the detail page + checkout, disables booked/blocked/past/advance-notice days (from `/api/listings/:slug/availability`), enforces `minNights`/`maxNights` while selecting, shows per-night override-aware price and total tooltip; paired with `GuestStepper` (`components/search/guest-stepper.tsx`, adults 1..maxGuests, children/infants with paying-guest clamping from `lib/guests.ts`) and the live `PricePanel` / `MobileReserveBar`
- [x] `GuestStepper` with max-guests enforcement — shared `GuestStepper` + `clampGuests`/`formatGuestsLabel` (`lib/guests.ts`); server re-validates `adults + children ≤ maxGuests` with `MAX_GUESTS` (422) and infants never count as paying guests
- [x] `POST /api/listings/:id/price` + live price panel updates (₹, en-IN grouping) — `app/api/listings/[slug]/price/route.ts` (slug or UUID, 60/min/IP, uncached) → `quoteListingStay` → `computeStayQuote`/`calculatePrice` (`lib/booking-quote.ts`, `lib/pricing.ts`): availability, min/max nights, advance notice, overrides, discounts, extra-guest/cleaning fees, service fee, tax, `totalFormatted` with `formatINR`; 409 `DATE_UNAVAILABLE`/`MIN_NIGHTS`/`MAX_GUESTS` carries nearest alternative ranges; `use-price-quote.ts` powers the debounced live panel + checkout summary
- [x] `POST /api/bookings` with serializable transaction + conflict handling — `app/api/bookings/route.ts` → `createBooking` (`lib/booking-service.ts`): serializable transaction + `SELECT … FOR UPDATE` on the listing + DB exclusion constraint, 15-min `PENDING` hold, server recomputes the quote (client total never trusted), 5/10 min/IP rate limit, optional `Idempotency-Key` (20-min in-memory store, payload hash mismatch 409), 409 conflict payload with alternatives
- [x] `lib/payments.ts` adapter + `lib/razorpay.ts`: create Razorpay Order (amount in paise, `INR`), test-mode Checkout script — provider abstraction (`mock` auto-mode when keys are missing/placeholders, real Razorpay Orders API otherwise), HMAC `order_id|payment_id` signatures (`razorpay_signature`), raw-body webhook HMAC (`x-razorpay-signature`), `POST /api/payments/mock` returns the same signed payload Checkout would hand the browser (`method: upi | card`), `lib/client-payments.ts` loads Checkout when configured
- [x] `/book/[listingId]` checkout page + guest form (email + +91 mobile) + policy checkbox — `app/(public)/book/[listingId]/page.tsx` + `checkout-client.tsx`: prefill from URL dates/guests, listing summary + price breakdown from the price API, contact details (email, Indian mobile validated via `normalizeIndianPhone`, name), notes, cancellation policy checkbox (`acceptPolicy`), submit → `POST /api/bookings` → mock/real checkout → `POST /api/payments/verify` → `/booking/[reference]`; 409 conflict banner lists alternative date ranges with links; missing/invalid dates redirect/return to the listing availability; signed-out guests only (no account needed)
- [x] `POST /api/payments/verify` (HMAC signature check) + `/api/webhooks/razorpay` (captured, failed, refund) — verify checks order belongs to the booking + HMAC signature, marks `CONFIRMED`/`PAID` and sends the confirmation email, replay-safe; webhook route verifies the raw body + dedupes on `payment_webhook_events.event_id`: `payment.captured` confirms (amount mismatch → `FLAGGED_AMOUNT_MISMATCH`, late payment on non-pending → `FLAGGED_REVIEW`), `payment.failed` records `FAILED` without releasing the hold, `refund.processed` marks `REFUNDED` + cancels; ignored/orphan events return 200, bad signature 400
- [x] `PENDING` expiry (cron or on-read cleanup) — `expireStaleHolds()` runs lazily before availability/quote/create/lookup/mock/confirmation reads and via `GET /api/cron/expire-holds` (`Authorization: Bearer <CRON_SECRET>` or `x-cron-secret`; 503 when secret is missing/placeholder, 401 when wrong); expired holds become `CANCELLED` with reason "Payment window expired", release dates and cannot be paid
- [x] Confirmation page + `.ics` download — `app/(public)/booking/[reference]/page.tsx` (noindex; status hero, reference, stay + dates/guests, price breakdown, policy, address only when `CONFIRMED`, payment/cancel actions via `booking-actions.tsx`); `GET /api/bookings/:reference/ics` (`lib/ics.ts`) returns RFC 5545 VCALENDAR/VEVENT with IST `TZID=Asia/Kolkata` times, 75-char folding, `text/calendar` + attachment headers
- [x] Guest lookup `/trips/lookup` — `app/(public)/trips/lookup/page.tsx` + `trips-lookup-client.tsx`: reference + booking email (email-gated to prevent enumeration; `GET /api/bookings/:reference?email=`, 30/min/IP), shows status, dates, total and links to the confirmation page; header nav includes "Trips"
- [x] Emails: booking received, confirmed, cancelled (Resend or console) — `lib/email/{index,templates,transport}.ts`: Resend when `RESEND_API_KEY` is set, otherwise console adapter writes HTML to `dev-mail/{stamp}-{template}-{reference}.html` + logs a PII-free line; sent on hold creation, confirmation and cancellation/refund; failures are swallowed and never break a booking flow
- [x] Conflict UX: 409 banner + alternative dates — date/price/panel and checkout handle 409 `DATE_UNAVAILABLE`/`MIN_NIGHTS`/`MAX_GUESTS` (with `alternatives`: nearest valid check-in/out ranges recomputed with prices); checkout shows an inline alert with clickable alternative ranges and keeps the guest's details, availability calendar refreshes; pending holds also block other guests
- [x] Guest self-cancel — `POST /api/bookings/:reference/cancel` (`lib/booking-policy.ts` + `cancelBooking` in `lib/booking-service.ts`): `FLEXIBLE` (100% ≥24h), `MODERATE` (100% ≥120h / 50% ≥48h), `STRICT` (50% only ≥336h / check-in time IST); confirmed bookings only, `CANCELLED` + `cancellation_reason`, refund eligibility decision, cancellation email, 5/h/IP rate limit, 409 `CANCELLATION_NOT_ALLOWED` when not allowed; confirmation page hides the address once cancelled

**Done when:** Flow A works end to end in Razorpay test mode (test UPI + test card); two parallel booking attempts cannot both succeed (test with a script hitting the API twice); all totals show in ₹ with Indian digit grouping. ✅ (mock/test checkout path verified end to end; real Razorpay Orders + Checkout activate automatically once live test keys are configured in `.env.local`.)

**Verified:** `npm run lint` ✅ (0 problems) · `npm run typecheck` ✅ · `npm run test` ✅ (191/191 across 11 files; 68 new tests in `tests/unit/{booking-quote,booking-policy,booking-validation,ics,razorpay,booking-infra}.test.ts`) · `npm run format:check` ✅ · `npm run build` ✅ (29 pages; `/book/[listingId]`, `/booking/[reference]`, `/listings/[slug]` Partial Prerender; 12 new API routes dynamic). `next start` smoke script against the seeded DB (26/26 checks, all smoke rows and webhook events cleaned up afterwards): price quote 5 nights = ₹13,890 with en-IN grouping and 5-night breakdown (200), validation 422 with field paths, unknown listing 404; Flow A `POST /api/bookings` 201 `PENDING`/`UNPAID` with 15-min `expiresAt` + `order_test_…`, `Idempotency-Key` replay 201 (`Idempotency-Replayed: true`) and payload mismatch 409; email-gated lookup (wrong email 404, bad email 422, PENDING hides address), pending dates blocked for other guests (409 + alternatives); `/api/payments/mock` UPI payload → tampered signature 400 `INVALID_SIGNATURE`, wrong order 409, valid verify 200 `CONFIRMED` (replay idempotent) and test-card method confirms a second booking; confirmation page renders noindex meta, reference, hero, formatted total and address (only after CONFIRMED), `.ics` returns `text/calendar` attachment with `BEGIN:VCALENDAR`, `DTSTART;TZID=Asia/Kolkata` and `X-ROHOUSE-REFERENCE`; `/book/[listingId]?checkIn=2027-08-05&checkOut=2027-08-08&adults=2` 200 prefilled ("5–8 Aug 2027"), no-dates `/book/[listingId]` falls back to listing availability, `/trips/lookup` 200, unknown `/booking/RH-ZZZZZZ` streams 200 soft-404 with noindex + not-found UI (documented Cache Components behavior); `dev-mail/` got booking-received, booking-confirmed and booking-cancelled HTML files; webhook bad signature 400 `INVALID_SIGNATURE`, `payment.captured` confirms + replay `DUPLICATE`, `refund.processed` cancels + `REFUNDED` + sends cancellation email + duplicate-safe, `payment.failed` records `FAILED` while leaving the hold payable (retry succeeds), unknown/orphan events 200 `IGNORED`/`IGNORED_UNKNOWN_BOOKING`, amount mismatch `FLAGGED_AMOUNT_MISMATCH` without confirming; two parallel `POST /api/bookings` for the same dates → `[201, 409]` with exactly 1 `PENDING` hold in DB; self-cancel on a paid flexible booking 200 + refund eligible + dates released, repeat cancel and cancel of a PENDING hold 409 `CANCELLATION_NOT_ALLOWED`, cancelled confirmation page hides address; stale hold (`expires_at` in the past) lazy-expired, mock pay 409, lookup `CANCELLED`/`UNPAID`, dates bookable again, cron 503 without configured secret; validation 422/404/409 + `MAX_GUESTS`; rate limits 429 on 6th booking, 61st price quote, 31st lookup and 6th cancel. Also fixed `SiteHeader` (`usePathname` now inside Suspense) and a timezone bug found by the smoke run: `@prisma/adapter-pg` encodes `timestamptz` as UTC wall-clock strings and normalizes returned offsets to `+00:00`, so the PG session timezone must be UTC — `lib/db.ts` and `prisma/seed.ts` now pass `options: "-c timezone=UTC"` to `PrismaPg` (previously on this machine's `Asia/Calcutta` PG session, stored `expires_at` was 5h30m behind JS `now()` and raw SQL `now()` comparisons drifted).

**Notes for Phase 5:** New migration `20261222000000_payment_webhook_events` is committed and applied — `npm run db:deploy` now runs 4 migrations (`init`, constraints, search indexes, payment webhook events). Always create Prisma clients with `new PrismaPg({ connectionString, options: "-c timezone=UTC" })` (see `lib/db.ts` / `prisma/seed.ts`); without it every `timestamptz` write is shifted by the Postgres session offset and DB-side `now()` defaults no longer match JS `Date` values. Admin surfaces will need the same helpers: `requireRole()`, Argon2 (`lib/password.ts`), audit writes, and `revalidateTag("listings")`/`cacheTag` from Phase 2 for publish/edit visibility. Rate limits (`lib/rate-limit.ts`) and idempotency entries (`lib/idempotency.ts`) are in-memory per process — fine for single-instance dev/tests, but move to a shared store (DB/Redis) before multi-instance production; `lib/booking-service.ts` owns all booking state transitions (`expireStaleHolds`, `createBooking`, `verifyBookingPayment`, `handleRazorpayWebhook`, `cancelBooking`) and admin confirm/cancel/modify should reuse them rather than duplicating policy logic (`lib/booking-policy.ts`). Payment mode is automatic: placeholder/missing Razorpay keys → built-in mock checkout (`POST /api/payments/mock`, keyId `rzp_test_mock_rohouse`, webhook secret `rohouse_mock_webhook_secret`); real test keys switch to Razorpay Orders + Checkout without code changes. Email falls back to `dev-mail/` console files unless `RESEND_API_KEY` is set; both are safe for admin notification emails later. `SiteHeader` is a Suspense-wrapped client `usePathname()` island — keep any new shared nav client components inside Suspense or read the path in a server wrapper. With Cache Components, `notFound()` inside streamed request-time content returns HTTP 200 + noindex + the 404 UI (fine for UX, don't assert 404 status in tests); unknown non-listing routes still return real 404.

---

## Phase 5 — Admin Auth & Listings CRUD (3–4 days) ✅ DONE

- [x] Auth.js setup, credentials provider, Argon2 hashing, JWT with role — Auth.js v5 (`lib/auth.ts`) credentials provider with the Phase 1 Node `scrypt` hasher (`lib/password.ts`; Argon2 was not added as a dependency), JWT session (`maxAge` 8h) carrying `id` + `role`; only `ADMIN` / `MANAGER` sign in (`OWNER`/`GUEST` → `?code=not_authorised`), wrong password → `invalid_credentials`, per-IP rate limit 10 attempts / 10 min → `rate_limited`
- [x] `middleware.ts` + `requireRole()` guard helper — Next 16 renamed middleware to `proxy.ts` (Node runtime) wrapping Auth.js: `/admin/*` redirects to `/admin/login?next=…`, `/api/admin/*` returns 401 `UNAUTHORIZED`; every admin route handler/page also calls `requireRole()` / `requireAdminPage()` (`lib/auth-guard.ts`) as defense in depth
- [x] Admin login page (separate from guest auth) — `app/(admin)/admin/login/page.tsx` + `components/admin/login-form.tsx` (error-code mapping, demo-account quick fill); already signed-in admins are redirected to `/admin`
- [x] Admin shell: sidebar, topbar, mobile nav — `components/admin/admin-shell.tsx` in the guarded `app/(admin)/admin/(panel)/layout.tsx` (`PanelGate` inside Suspense), mobile sheet nav, user menu, sign out, toast provider; `(panel)` route group keeps `/admin/...` URLs
- [x] Dashboard: KPI cards, revenue chart, occupancy, upcoming check-ins — `/admin` + `GET /api/admin/stats?range=7d|30d|90d|12m`; `lib/admin/stats.ts` + pure `stats-calc.ts` compute paid-booking revenue, confirmed bookings, avg nightly rate, occupancy, published listings, 12 IST-month revenue series (Recharts), upcoming check-ins and needs-attention; unknown range falls back to `30d`
- [x] Listings table with filters + actions — `/admin/listings` + `GET /api/admin/listings` (status tabs with counts, search `q`, city filter, pagination clamped to the last page); row actions Edit, Preview, Publish/Unpublish, Duplicate, Archive/Delete (confirmation explains bookings-aware outcome)
- [x] `ListingWizard` 8 steps with validation + autosave — `components/admin/listing-wizard.tsx` + `wizard-step-forms.tsx` + `wizard-review-step.tsx` + `seasonal-overrides.tsx`: basics → location → capacity → pricing → photos → amenities → rules & seasons → review, per-step zod slices (`lib/validation/admin.ts`), draft created when leaving Location, autosave PATCH 1.5 s after edits, `?step=` URL sync, beforeunload warning, guest card + publish checklist + Publish/Unpublish on Review
- [x] `ImageUploader` with reorder + cover selection (local storage driver) — `components/admin/image-uploader.tsx`: click/drag upload (max 12 per listing, ≤ 10 MB, jpg/png/webp/avif verified by magic bytes + dimensions via `lib/image-meta.ts`), all-or-nothing batch, drag/star reorder (first is cover), alt-text PATCH, delete; local driver in `lib/storage.ts` writes `public/uploads/listings/<listingId>/<uuid>.<ext>` and runtime files are served by `app/uploads/[...path]/route.ts` (Next only serves `public/` files present at build time)
- [x] Publish validation + preview mode — `getPublishChecklist()` / `PUBLISH_RULES` in `lib/validation/admin.ts`; publishing — and editing an already-published listing — re-checks the merged state and returns 422 `details.fields` with nothing written; read-only preview at `/admin/listings/[id]/preview` (Preview mode banner, status badge, Back to editor / View live / Publish actions, gallery, host card, facts, amenities, rules, sticky prices/fees/discounts/seasonal rates, `noindex`)
- [x] Duplicate / archive actions — duplicate → DRAFT title with `(copy)` + `-copy` slug, copies fields, amenities, images (cover first) and featured flag but not overrides/ratings, audit `listing.duplicated` on the new copy; `DELETE /api/admin/listings/:id` archives (`ARCHIVED`, audit `listing.archived`, bookings kept) when the listing has bookings, otherwise hard-deletes rows and stored files (`listing.deleted`)
- [x] `audit_logs` writes on every mutation — `writeAuditLog()` (`lib/audit.ts`) inside the same transaction for create/update/publish/unpublish/archive/delete/duplicate plus every image/override change; `GET /api/admin/audit?entity=listing&id=<uuid>` returns the trail with actor name/email

**Done when:** an admin can create, publish, edit, duplicate, archive a listing, and the public site reflects it immediately.

**Verified:** `npm run lint` ✓ (0 problems) · `npm run typecheck` ✓ · `npm run test` ✓ (250/250 across 15 files; 59 new tests in `tests/unit/{admin-validation,admin-form,admin-stats,image-meta}.test.ts`) · `npm run format:check` ✓ · `npm run build` ✓ (42 pages; admin panel pages Partial Prerender, `/api/auth/[...nextauth]` + 11 new `/api/admin/**` routes + `/uploads/[...path]` dynamic). `next start` smoke script against the seeded DB (32/32 checks; all smoke rows, audit rows and uploads cleaned up afterwards): ADMIN and MANAGER sign-in (session carries `role` + `id`), guest/owner → `not_authorised` with no session, wrong password → `invalid_credentials`, 11th attempt from one IP → `rate_limited`; unauthenticated admin API → 401 `UNAUTHORIZED`, `/admin/*` → redirect to `/admin/login?next=…`, signed-in `/admin/login` → `/admin`; create full draft (201, slug `city-title`, `managerId`, audit row, malformed JSON 422 path `""`, bad fields 422, unknown/non-uuid id 404); publish gate on a draft without photos/amenities → 422 `images` + `amenities`, stays DRAFT, no audit; draft invisible on `/api/listings`, `/api/listings/[slug]` 404, `/search` and `/listings/[slug]`; image upload of 3 PNGs (201, cover first, dimensions sniffed, files on disk and served `200 image/png` from `/uploads/...`), invalid/non-image/mime-mismatch batch 422 all-or-nothing, reorder + cover change, alt PATCH (201 chars → 422), delete removes row + file, re-upload restores 3; seasonal overrides create 201 / reversed range 422 / overlapping range 422 / delete 200 + audits; publish → listing immediately on `/api/listings`, `/api/listings/[slug]`, `/listings/[slug]` HTML and `/search`; price edit on a published listing reflects immediately, invalid edit (short description, `minNights > maxNights`) → 422 with DB unchanged; unpublish hides it everywhere and republish restores; duplicate → 201 DRAFT `-copy` with copied images/amenities, no overrides, audit on the copy; `DELETE` with a booking → `action: "archived"`, booking untouched; without bookings → `action: "deleted"`, rows gone, stored files removed, repeat 404; stats shape + bogus range → `30d`; admin list filters/counts/cities + out-of-range page clamp + invalid status 422; audit endpoint returns every action with actor (invalid id 422); admin pages render (dashboard, listings, new, edit, `?step=photos`, preview for published/draft/missing, Phase 6 placeholders). Browser-verified via the in-app browser: manager sign-in → dashboard KPIs/charts, full wizard (basics → location → "Create draft & continue" → capacity/pricing defaults → drag-drop upload of 3 real PNGs → 4 amenities → rules → review checklist 8/8 → Publish listing with badge/toast/"View live"), public listing page through `next/image` (optimized images from `/uploads/...` render at real dimensions), preview page (banner, Published badge, Back to editor/View live), listings table row with cover thumbnail, no console errors. Found and fixed during verification: runtime uploads 404ed under `next start` because `public/` is snapshotted at build time → added `app/uploads/[...path]/route.ts` + `readStoredImage()` in `lib/storage.ts`.

**Notes for Phase 6:** Every new `/api/admin/*` route must start with `const guard = await requireRole(); if (!guard.ok) return guard.response;`, and write audit rows with `writeAuditLog({ actorId, action, entity, entityId, metadata, ip }, tx)` (input first, optional transaction client second) in the same transaction; use `actorFrom(guard.user, request)` (`lib/admin/route-helpers.ts`). Panel pages are guarded automatically by `PanelGate` in `app/(admin)/admin/(panel)/layout.tsx` — put new pages under `(panel)` and they inherit the shell + auth redirect. Any admin mutation that changes data cached on the public site must call `invalidateListingsCache()` (`revalidateTag("listings", { expire: 0 })` in Route Handlers; `updateTag` is Server-Action-only) so home/listing/search/sitemap reads reflect it on the very next request. Reuse `lib/booking-service.ts` (`expireStaleHolds`, `cancelBooking`, …) for admin confirm/cancel/modify so policy, refund eligibility, blocks and emails stay in one place, and name audit actions `booking.*` with `entity: "booking"` (the audit API already accepts any entity). Reuse `lib/admin/stats-calc.ts` IST helpers (`istDateKey`, `istMonthKey`, `shiftIsoDate`, `rangeDays`) for calendar/booking date math so IST day boundaries stay consistent with the dashboard. There is no settings model in `prisma/schema.prisma` yet — tax/GST %, GSTIN, fee defaults and policies need a storage decision (new model + migration, or env) before wiring the Settings page. Runtime-uploaded photos are only served through `app/uploads/[...path]/route.ts`; keep the `/uploads/listings/<uuid>/<uuid>.<ext>` URL shape if S3 is added later. pg 8 occasionally logs `DeprecationWarning: Calling client.query() when the client is already executing a query` during the dashboard's parallel Prisma aggregates — harmless on pg 8, revisit before pg 9. When browser-testing streamed admin pages in the in-app browser, keep the tab focused: background tabs pause `requestAnimationFrame`, which delays React's streamed Suspense swap (content is present but stays hidden until focused).

---

## Phase 6 — Admin Bookings & Calendar (3–4 days)

- [ ] Bookings table: filters, sorting, pagination
- [ ] `BookingDrawer`: breakdown, guest info, timeline, notes
- [ ] Confirm / cancel (with reason) / modify dates (re-validated)
- [ ] Manual booking creation
- [ ] `CalendarBoard`: rows × days, colors, legend
- [ ] Drag-select → block / unblock / new booking / view
- [ ] Conflict prevention when blocking over bookings
- [ ] `.ics` export per listing
- [ ] Guests list
- [ ] Settings page (profile, fee defaults, **tax/GST % + GSTIN field**, policies)

**Done when:** Flow C and Flow D work; blocked dates disappear from public search immediately.

---

## Phase 7 — AI Booking Assistant (local LLM) (2–3 days)

Spec: `09-ai-booking-assistant.md`.

- [ ] `lib/ai/provider.ts` — Ollama chat + tool-calling adapter (OpenAI-compatible fallback via env)
- [ ] `lib/ai/tools.ts` — read-only domain tools: `lookupBooking`, `searchListings`, `checkAvailability`, `quotePrice`, `getListing`, `getCancellationPolicy`
- [ ] Identity rule: booking lookup requires reference + matching email, or signed-in owner
- [ ] `POST /api/assistant/chat` — SSE streaming, max 4 tool calls/turn, rate limit, redacted logs to `assistant_*`
- [ ] System prompt with guardrails (no writes, no PII leakage, no invented data, prompt-injection resistance, English/₹)
- [ ] `AssistantWidget` (floating trigger + panel/sheet, chips, streaming, CTA links, offline fallback)
- [ ] Context-aware suggestion chips on listing detail, confirmation, lookup pages
- [ ] Unit tests for tool access control (non-matching email → refusal, no data leak) + prompt-injection cases
- [ ] `.env.example`: `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `ASSISTANT_ENABLED`; `ollama pull` documented in README

**Done when:** a guest can ask "Is RH-7F3K9Q confirmed and what's the cancellation policy?" and get a correct, grounded answer from the local model; asking for a booking with a wrong email leaks nothing; assistant performs no writes. Works with Ollama stopped → clean fallback message.

---

## Phase 8 — Polish & Hardening (3–4 days)

- [ ] Responsive audit at 360/768/1024/1440 on all pages
- [ ] Accessibility audit: keyboard pass, axe-core, focus order, labels, contrast
- [ ] Empty/error/loading states everywhere
- [ ] Image optimization check + `sizes` correctness
- [ ] Security pass: guards on all admin routes, rate limits, headers, upload validation
- [ ] Performance: bundle analysis, lazy-load calendar/gallery, font preload
- [ ] Copy pass on all microcopy
- [ ] Metadata/OG for every public page
- [ ] README complete: setup, env, seed, demo creds, architecture notes

**Done when:** the acceptance checklist in `prompt.md` §11 is fully ticked.

---

## Phase 9 — Test & Deploy (2–3 days)

- [ ] Full Playwright suite for the 5 flows + assistant smoke test
- [ ] CI: GitHub Actions running lint/typecheck/test/build on PR
- [ ] Preview deploy on Vercel + Neon DB (`ap-south-1`)
- [ ] LLM container for production (Ollama on a small GPU/CPU VM, or OpenAI-compatible fallback) reachable over HTTPS from Vercel
- [ ] Production env vars, Razorpay live/test webhook endpoint registered
- [ ] Smoke test on production URL
- [ ] Backup + restore procedure documented
- [ ] Launch checklist signed off (`07-testing-deployment.md` §9)

---

## Backlog (post-v1)

| Item                                                       | Value     | Effort |
| ---------------------------------------------------------- | --------- | ------ |
| Reviews + ratings                                          | Trust     | M      |
| Saved searches + alerts                                    | Retention | S      |
| iCal import                                                | Ops       | M      |
| Owner payout reports                                       | Ops       | M      |
| Promo codes                                                | Growth    | S      |
| WhatsApp confirmations (Cloud API)                         | Retention | M      |
| Hindi + regional languages                                 | Reach     | L      |
| Assistant writes (cancel/reschedule via chat with confirm) | Support   | M      |
| Map-based search                                           | Discovery | L      |
| Host messaging                                             | Ops       | L      |
| PWA + offline                                              | Mobile    | M      |

---

## Definition of Done (every task)

- Code typed, linted, formatted.
- Happy path + at least one failure path handled.
- Loading, empty, and error states present.
- Responsive at 360 px and 1440 px.
- Keyboard operable.
- Money/date logic covered by a test.
- Docs updated if behavior diverged from the plan.

---

## Total Estimate

| Phase                           | Days                                |
| ------------------------------- | ----------------------------------- |
| 0 Setup                         | 0.5–1                               |
| 1 Data                          | 1–2                                 |
| 2 Public                        | 3–4                                 |
| 3 Search                        | 2–3                                 |
| 4 Booking                       | 3–4                                 |
| 5 Admin CRUD                    | 3–4                                 |
| 6 Admin ops                     | 3–4                                 |
| 7 Booking assistant (local LLM) | 2–3                                 |
| 8 Polish                        | 3–4                                 |
| 9 Test/Deploy                   | 2–3                                 |
| **Total**                       | **~23–32 focused days (5–6 weeks)** |
