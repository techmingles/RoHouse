# 08 — Decisions & Open Questions

## A. Decisions already made (defaults)

These are the assumptions baked into the plan. Change any of them before Phase 1 if they don't fit.

| #      | Decision                                                                                                                                                                              | Rationale                                                                                                                                 | Reversible?                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| ADR-01 | **Next.js 15 App Router + TypeScript**                                                                                                                                                | SSR for SEO, one codebase for public + admin, server actions for mutations                                                                | Hard to reverse late; easy now |
| ADR-02 | **PostgreSQL** (not MySQL/SQLite)                                                                                                                                                     | `daterange` + `EXCLUDE` constraints give a DB-level guarantee against double bookings                                                     | Hard                           |
| ADR-03 | **Prisma** ORM                                                                                                                                                                        | Typed schema, migrations, seeding; raw SQL escape hatch for constraints                                                                   | Medium                         |
| ADR-04 | **Tailwind + shadcn/ui**                                                                                                                                                              | Accessible primitives, fast consistent UI, easy theming                                                                                   | Medium                         |
| ADR-05 | **Money as integer paise (₹1 = 100 paise)**, single currency per listing                                                                                                              | Eliminates float errors; standard for Indian payment gateways                                                                             | Hard (data)                    |
| ADR-06 | **Dates as calendar `DATE`**, half-open ranges `[checkIn, checkOut)`                                                                                                                  | Checkout day can be the next guest's check-in; no timezone drift                                                                          | Hard (data)                    |
| ADR-07 | **Server is the only source of truth** for price & availability                                                                                                                       | Client-computed totals are display-only                                                                                                   | No                             |
| ADR-08 | **Guest checkout allowed** (email + Indian mobile required), accounts optional                                                                                                        | Lower friction; email/phone is enough to deliver confirmation and WhatsApp-ready                                                          | Easy                           |
| ADR-09 | **Razorpay** (UPI, cards, netbanking, wallets) in test mode for v1, behind a `PaymentProvider` adapter                                                                                | India-first: UPI dominates domestic payments, Razorpay is standard for Indian SaaS/marketplaces, Stripe India is invite-only              | Medium                         |
| ADR-10 | **`PENDING` holds expire after 15 minutes**                                                                                                                                           | Prevents abandoned checkouts from locking inventory                                                                                       | Easy                           |
| ADR-11 | **Listings with bookings are archived, never deleted**                                                                                                                                | Preserves history and financial records                                                                                                   | No                             |
| ADR-12 | **Single service fee (12%) + optional tax %** configurable globally; **GST slabs deferred** to a launch-config layer                                                                  | Simple, transparent pricing model; Indian GST on short-term stays depends on tariff slab and entity type                                  | Easy                           |
| ADR-13 | **No reviews in v1** (table prepared)                                                                                                                                                 | Scope control; ratings shown only if seeded                                                                                               | Easy                           |
| ADR-14 | **Local file storage in dev, S3-compatible (or Cloudinary) adapter in prod**                                                                                                          | No cloud account needed to start                                                                                                          | Easy                           |
| ADR-15 | **English (en-IN) only**, IST (`Asia/Kolkata`) timezone                                                                                                                               | Fastest path to a complete product; i18n is a later layer                                                                                 | Medium                         |
| ADR-16 | **India-first defaults**: INR pricing, Indian destinations, `+91` phones, `en-IN` number/date formatting, IST check-in/out                                                            | Every template, seed row and test matches the target market; no lorem-EU leftovers                                                        | Easy                           |
| ADR-17 | **Local LLM booking assistant ("Ask RoHouse")**: Ollama + `qwen2.5:7b-instruct`, tool-calling against read-only domain services (no text-to-SQL), optional OpenAI-compatible fallback | Self-hosted, no per-message API bill, answers from live DB safely; 7B model reliable at tool choice; spec in `09-ai-booking-assistant.md` | Medium                         |
| ADR-18 | **Assistant is read-only in v1** — no cancel/modify/book via chat; identity = booking reference + matching email or signed-in ownership                                               | Removes highest-risk failure modes (wrong cancellation, data leak); links to the real UI instead                                          | Easy                           |

---

## B. Decisions locked (owner delegated selection)

You delegated these choices, then revised the market to **India / INR**. The selections below are final for v1 and are now reflected across the plan. Each remains changeable until its phase starts, but the build will not pause on them.

| #   | Question          | Selected                                                                                                                                                    | Why this is the best fit                                                                                                                                                        |
| --- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Market & currency | **INR (₹)** · Goa, Mumbai, Jaipur, Manali                                                                                                                   | India's short-term rental demand is concentrated in leisure (Goa, Manali, Jaipur) plus business/urban (Mumbai); ₹ pricing with Indian digit grouping matches guest expectations |
| 2   | Payments          | **Razorpay, test mode** — UPI intent/collect, cards, netbanking, wallets                                                                                    | UPI is the dominant Indian payment method; Razorpay test mode gives instant sandbox UPI + card flows; adapter keeps Stripe/PayU/PhonePe swappable                               |
| 3   | Guest auth        | **Guest checkout** (email + +91 mobile required), accounts optional; email + password only, no OAuth in v1                                                  | Lowest booking friction; mobile number enables host/guest coordination and future WhatsApp confirmations                                                                        |
| 4   | Admin model       | **Multi-manager with scoped listings** + `ADMIN` super role; `OWNER` read-only deferred to v1.1                                                             | Matches the stated "property managers" use case; scoping is cheap now and painful to retrofit                                                                                   |
| 5   | Fees & taxes      | **12% service fee**, **0% tax** default in dev; GST slabs (5% / 18% by tariff, homestay rules) to be configured before launch                               | Transparent, predictable totals; tax rules vary by state/tariff and belong in a config layer                                                                                    |
| 6   | Cancellation      | **Moderate** default (full refund ≥5 days, 50% ≥48 h); Flexible/Strict selectable per listing; guests may self-cancel within policy                         | Balances guest confidence with host protection; per-listing override covers strict units                                                                                        |
| 7   | Branding          | **Terracotta + warm off-white** (drawn from Indian terracotta, lime-wash walls, indigo accents), Instrument Serif wordmark, `rohouse.in` placeholder domain | Distinct from Airbnb's coral/white, feels local without being clichéd, serif gives the curated, editorial feel                                                                  |
| 8   | Hosting           | **Vercel + Neon Postgres** (Mumbai region `ap-south-1`); local **Docker Postgres** for development                                                          | Low-latency for Indian users, zero-config Next.js deploys, preview branches per PR                                                                                              |
| 9   | Media             | **Local disk in dev**, S3-compatible (or Cloudinary) adapter for production                                                                                 | Start with no cloud account; adapter interface means no caller changes when switching                                                                                           |
| 10  | Languages         | **English (en-IN)** for v1; Hindi/regional languages deferred                                                                                               | Fastest path to a complete product; i18n is a contained later layer                                                                                                             |

### Consequences baked into the build

- Seed data is **INR across Goa, Mumbai, Jaipur, Manali** with realistic Indian nightly rates (₹1,200–₹18,000); no currency conversion code in v1.
- All money columns end in `_paise`; example numbers use clean rupee values (e.g., ₹2,500 = `250000` paise).
- Timestamps are stored UTC; UI renders in **IST** (`Asia/Kolkata`), check-in **13:00**, check-out **11:00**.
- Phone validation defaults to **10-digit Indian mobile** (`+91` prefix, 6–9 start).
- `bookings` stores `payment_provider` (`RAZORPAY`), `payment_order_id`, `payment_id`; `bookings.source` supports `WEB` and `MANUAL`; `MANUAL` skips the gateway entirely.
- `users.role` includes `OWNER` in the enum but no owner UI until v1.1 — avoids a migration later.
- Cancellation policy is a per-listing field (`flexible | moderate | strict`) with `moderate` as the default; refunds are recorded as intent, executed manually in the Razorpay dashboard.
- Storage calls go through `lib/storage.ts`; payment calls go through `lib/payments.ts` — swapping providers is an env change.
- All copy, dates, and money formatting go through helpers (`formatINR`, `formatDateIST`) so i18n can wrap them later.

### Still needs your input later (non-blocking)

These do not stop development; they are needed before **production launch**, not before Phase 0.

- [ ] Real domain name (replaces `rohouse.in` placeholder)
- [ ] Live Razorpay account (KYC approved) + webhook endpoint; or confirm Stripe India if you already have it
- [ ] GST configuration: applicable slab, GSTIN, state-wise rules, invoice format
- [ ] Production database credentials (Neon Mumbai project)
- [ ] S3/Cloudinary bucket credentials (AWS `ap-south-1` or Cloudinary)
- [ ] Real listing photos to replace seed images
- [ ] Business entity details for invoices / terms / privacy policy (Indian IT Rules & DPDP Act compliance)
- [ ] Assistant hosting: a small GPU/CPU VM for Ollama (recommended) **or** an OpenAI-compatible API key as fallback; confirm `qwen2.5:7b-instruct` or preferred local model

---

## C. Risks & Mitigations

| Risk                                             | Impact                  | Mitigation                                                                                                                   |
| ------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Double booking under concurrency                 | Critical (money, trust) | Serializable transaction + `FOR UPDATE` + DB `EXCLUDE` constraint + concurrent integration test                              |
| Price mismatch client vs server                  | High (disputes)         | One `calculatePrice` function used everywhere; client totals display-only                                                    |
| Timezone/date bugs in night counts               | High                    | Date-only strings, `differenceInCalendarDays`, explicit IST formatting, tests across month boundaries                        |
| Abandoned checkouts locking dates                | Medium                  | 15-min `PENDING` expiry + cron cleanup                                                                                       |
| Image-heavy pages slow on Indian mobile networks | Medium                  | `next/image`, AVIF, responsive `sizes`, lazy load below fold; test on Slow 4G                                                |
| Payment gateway rejection / UPI failure          | High (lost bookings)    | Razorpay test modes for UPI + cards; clear retry states; `PENDING` hold kept until payment success; webhook fallback polling |
| GST non-compliance at launch                     | High (legal)            | Tax % configurable, invoices carry GSTIN fields; flagged as a launch blocker until confirmed                                 |
| Admin route exposed                              | Critical                | Two-layer guard (middleware + handler) + integration tests for 401/403                                                       |
| Scope creep into reviews/messaging               | Medium                  | Explicit non-goals; backlog table in `06-task-plan.md`                                                                       |
| Seed data drifting from schema                   | Low                     | Idempotent seed + CI runs it against a test DB                                                                               |
| Overlapping seasonal price overrides ambiguous   | Low                     | "Last created wins per night" rule, documented + tested                                                                      |

---

## D. Approval Checklist

Before development starts, confirm:

- [x] Stack (Next.js + Postgres + Prisma + Tailwind) approved
- [x] Currency + launch cities decided — **INR**, Goa / Mumbai / Jaipur / Manali
- [x] Payments: **Razorpay, test mode** (UPI + cards)
- [x] Auth: guest checkout with email + +91 mobile
- [x] Admin roles: multi-manager + super admin
- [x] Fees/tax defaults confirmed — 12% / 0% (GST configured pre-launch)
- [x] Cancellation policy default chosen — Moderate
- [x] Branding direction + domain — terracotta/off-white, `rohouse.in` placeholder
- [x] Hosting target — Vercel + Neon (`ap-south-1`), local Docker for dev
- [x] Language scope — English (`en-IN`), IST
- [x] Booking assistant — local LLM via Ollama (`qwen2.5:7b-instruct`), read-only tool-calling, reference+email identity, server-side streaming

**Planning is fully locked.** The only remaining gate is the owner's go-ahead to begin Phase 0.
