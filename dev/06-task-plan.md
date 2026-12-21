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

## Phase 4 — Booking Engine (3–4 days)

- [ ] `DateRangePicker` with disabled days, min-nights, price tooltips
- [ ] `GuestStepper` with max-guests enforcement
- [ ] `POST /api/listings/:id/price` + live price panel updates (₹, en-IN grouping)
- [ ] `POST /api/bookings` with serializable transaction + conflict handling
- [ ] `lib/payments.ts` adapter + `lib/razorpay.ts`: create Razorpay Order (amount in paise, `INR`), test-mode Checkout script
- [ ] `/book/[listingId]` checkout page + guest form (email + +91 mobile) + policy checkbox
- [ ] `POST /api/payments/verify` (HMAC signature check) + `/api/webhooks/razorpay` (captured, failed, refund)
- [ ] `PENDING` expiry (cron or on-read cleanup)
- [ ] Confirmation page + `.ics` download
- [ ] Guest lookup `/trips/lookup`
- [ ] Emails: booking received, confirmed, cancelled (Resend or console)
- [ ] Conflict UX: 409 banner + alternative dates

**Done when:** Flow A works end to end in Razorpay test mode (test UPI + test card); two parallel booking attempts cannot both succeed (test with a script hitting the API twice); all totals show in ₹ with Indian digit grouping.

---

## Phase 5 — Admin Auth & Listings CRUD (3–4 days)

- [ ] Auth.js setup, credentials provider, Argon2 hashing, JWT with role
- [ ] `middleware.ts` + `requireRole()` guard helper
- [ ] Admin login page (separate from guest auth)
- [ ] Admin shell: sidebar, topbar, mobile nav
- [ ] Dashboard: KPI cards, revenue chart, occupancy, upcoming check-ins
- [ ] Listings table with filters + actions
- [ ] `ListingWizard` 8 steps with validation + autosave
- [ ] `ImageUploader` with reorder + cover selection (local storage driver)
- [ ] Publish validation + preview mode
- [ ] Duplicate / archive actions
- [ ] `audit_logs` writes on every mutation

**Done when:** an admin can create, publish, edit, duplicate, archive a listing, and the public site reflects it immediately.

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
