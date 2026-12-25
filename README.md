# RoHouse

**Find your next stay.** An India-first short-term vacation rental marketplace — verified apartments, villas and lofts across Goa, Mumbai, Jaipur and Manali — with transparent ₹ pricing, live availability, a property-manager console, and a self-hosted AI booking assistant.

> Application documentation (v0.1.0, HTML + Word `.doc`): [`documentation/`](./documentation/README.md).
>
> Planning & engineering docs live in [`dev/`](./dev/README.md). Master build prompt: [`prompt.md`](./prompt.md).

## Status

| Phase | Description                                                                | State   |
| ----- | -------------------------------------------------------------------------- | ------- |
| 0     | Project setup, tokens, fonts, utils, tooling                               | ✅ Done |
| 1     | Data layer (Prisma schema, migrations, seed, pricing/availability modules) | ✅ Done |
| 2     | Public shell & listings                                                    | ✅ Done |
| 3     | Search & filters                                                           | ✅ Done |
| 4     | Booking engine + Razorpay                                                  | ✅ Done |
| 5     | Admin auth & listings CRUD                                                 | ✅ Done |
| 6     | Admin bookings & calendar                                                  | ✅ Done |
| 7     | AI booking assistant (local Ollama model)                                  | ✅ Done |
| 8     | Polish & hardening                                                         | ✅ Done |
| 9     | Tests & deployment                                                         | ⏳ Next |

Full plan: [`dev/06-task-plan.md`](./dev/06-task-plan.md) · AI assistant spec: [`dev/09-ai-booking-assistant.md`](./dev/09-ai-booking-assistant.md)

## Stack

- **Framework:** Next.js 16 (App Router) · React 19 · TypeScript (strict)
- **UI:** Tailwind CSS v4 · shadcn/ui (Radix) · lucide-react · Recharts · sonner
- **Data:** PostgreSQL 16 · Prisma 7
- **Auth:** Auth.js (NextAuth v5 beta)
- **Payments:** Razorpay (UPI, cards, netbanking, wallets) — test mode in dev
- **AI assistant:** local LLM via Ollama (`qwen2.5:7b-instruct`) + tool calling; optional OpenAI-compatible fallback
- **Testing:** Vitest · Playwright

## Prerequisites

- Node.js 22+ (developed on 24)
- npm 10+
- Docker Desktop (for local PostgreSQL)
- Optional: [Ollama](https://ollama.com) for the AI booking assistant
- Optional: Razorpay test account + webhook tunnel

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Environment
cp .env.example .env.local        # Windows: Copy-Item .env.example .env.local

# 3. Start PostgreSQL
docker compose up -d db

# 4. Apply migrations and seed demo data
npm run db:generate              # regenerate Prisma client if schema changed
npm run db:deploy                # apply committed migrations (or db:migrate in dev)
npm run db:seed                  # idempotent demo data

# 5. Run the app
npm run dev                      # http://localhost:3000
```

> **Database note:** the Docker compose file (`postgres:16`) is the standard local setup. During Phase 1 development Docker Desktop was unavailable on the build machine, so the migrations and constraints were verified against a temporary embedded PostgreSQL 16.16 instance on `localhost:5432`; no repo files depend on it. `db:deploy` applies all committed migrations (`init`, hand-written exclusion constraints, Phase 3 search indexes, Phase 4 payment webhook events, Phase 6 `workspace_settings` singleton).

## Scripts

| Script                            | Purpose                       |
| --------------------------------- | ----------------------------- |
| `npm run dev`                     | Start Next.js dev server      |
| `npm run build` / `npm start`     | Production build / serve      |
| `npm run lint`                    | ESLint                        |
| `npm run typecheck`               | `tsc --noEmit`                |
| `npm run format` / `format:check` | Prettier                      |
| `npm run test` / `test:coverage`  | Vitest unit/integration tests |
| `npm run test:e2e`                | Playwright end-to-end tests   |
| `npm run db:generate`             | Prisma client generation      |
| `npm run db:migrate`              | Create/apply dev migrations   |
| `npm run db:deploy`               | Apply migrations (production) |
| `npm run db:seed`                 | Idempotent demo data seed     |
| `npm run db:studio`               | Prisma Studio                 |

## Environment variables

All variables are documented in [`.env.example`](./.env.example). Key ones:

| Variable                                                | Notes                                                                                                                                               |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                          | PostgreSQL connection string                                                                                                                        |
| `AUTH_SECRET` / `AUTH_URL`                              | Auth.js v5 session config                                                                                                                           |
| `NEXT_PUBLIC_CURRENCY` / `NEXT_PUBLIC_LOCALE`           | `INR` / `en-IN`                                                                                                                                     |
| `APP_TIMEZONE`                                          | `Asia/Kolkata`                                                                                                                                      |
| `RAZORPAY_*`                                            | Razorpay test/live keys + webhook secret (placeholder keys run built-in mock checkout; emails/confirmations go to `dev-mail/` when Resend is unset) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL`                      | Local LLM for the booking assistant (`qwen2.5:7b-instruct`)                                                                                         |
| `LLM_PROVIDER`                                          | `ollama` (default) or `openai-compatible` (`OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL`)                                |
| `ASSISTANT_ENABLED`                                     | Toggle the assistant without redeploying code (`false`/`0`/`off` disables it; the widget shows the offline FAQ fallback)                            |
| `ASSISTANT_RATE_LIMIT_PER_10MIN`                        | Per-IP chat limit (default 20 per 10 minutes; over-limit returns `429 RATE_LIMITED` + `Retry-After`)                                                |
| `ASSISTANT_MAX_TOOL_CALLS` / `ASSISTANT_MAX_CONCURRENT` | Tool calls per user turn (default 4, max 8) / concurrent model requests (default 2)                                                                 |
| `STORAGE_DRIVER`                                        | `local` (dev) or `s3` (prod)                                                                                                                        |

## Local AI assistant (Ollama)

```bash
ollama pull qwen2.5:7b-instruct
ollama serve        # http://localhost:11434
```

Set `ASSISTANT_ENABLED=true` and `LLM_PROVIDER=ollama` in `.env.local`. In production, run Ollama on a small GPU/CPU VM or container and point `OLLAMA_BASE_URL` at it over HTTPS (serverless platforms like Vercel cannot run Ollama in-process). An OpenAI-compatible fallback is supported via `LLM_PROVIDER=openai-compatible`.

**What "Ask RoHouse" does**

- Floating launcher on public and marketing pages (lazy-loaded panel with streaming answers, context-aware suggestion chips on listing detail, booking confirmation and trip lookup pages, and CTA links to listings/bookings). Server-sent events come from `POST /api/assistant/chat` (`token`, `tool`, `done`, `error`).
- **Read-only** tool-calling over six domain tools: `lookupBooking`, `getListing`, `searchListings`, `checkAvailability`, `quotePrice`, `getCancellationPolicy` — all reuse the same pricing/availability/policy modules as the public site, so AI quotes match checkout (integer paise, `formatINR`, IST dates). No write tool exists; max 4 tool calls per turn plus a final text-only pass.
- **Booking privacy:** booking lookups require the booking reference **and** the email used to book, or a signed-in owner session. A wrong email returns a refusal with no booking data and no link. Tools never expose guest phone numbers, payment ids, internal notes or manager ids, and addresses are only revealed for `CONFIRMED` bookings.
- **Guardrails & logs:** prompt-injection attempts are refused before any model call; replies are limited to safe internal links; emails, Indian phone numbers and payment ids are redacted before `assistant_messages` content/tool args are stored, and again when admins view them. Conversations are scoped to the signed-in user or an HttpOnly `rh_assistant_sid` cookie (30 days). Admins can review recent conversations at `/admin/assistant` (or `GET /api/admin/assistant/conversations`), and anonymous/manager requests are rejected (`401` / `403`). Rate limit is 20 messages per 10 minutes per IP.
- **Offline fallback:** when the assistant is disabled, over the rate limit, or Ollama is unreachable, `/api/assistant/chat` returns `503 ASSISTANT_UNAVAILABLE` (or `429 RATE_LIMITED`) and the widget shows a friendly message plus static FAQ items and a support email link instead of failing.
- **Health probe:** `GET /api/health` returns `{ ok, db, assistant, version }` (`200` when the database responds, `503` otherwise; `Cache-Control: no-store`) for uptime checks.

## Polish & hardening (Phase 8)

- **Accessibility & responsive:** every public and admin page was audited with axe-core at 1440 px and 360 px (0 violations) and checked for horizontal overflow at 360/768/1024/1440. Skip link targets `#main`, named landmarks (`Admin sidebar`, `Price breakdown`, `Stay pricing`, `Stay pricing and booking`), focus-trapped mobile menu / lightbox / admin booking drawer with Escape restore, `role="img"` charts, `role="link"` disabled pagination and WCAG AA contrast tokens (primary `#b0432c`, hover `#8f3524`, warning `#855512`; dark warning `#e0a23f`).
- **Security:** CSP (`frame-ancestors 'none'; base-uri 'self'; object-src 'none'`), HSTS in production, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and `Permissions-Policy` on every response; 30/min/IP rate limits on payment verification, mock payments and booking `.ics` downloads (in addition to the limits listed in `.env.example`); admin guards on every page/API; strict image validation on uploads.
- **Metadata, SEO & content:** `pageMetadata()` emits canonical, Open Graph and Twitter cards for every public page; root site cards render from `lib/og-image.tsx` (`/opengraph-image`, `/twitter-image`); listing pages keep hashed per-listing images; `/sitemap.xml` lists 20 URLs including the info pages. New guest help pages: `/how-it-works`, `/about`, `/help`, `/cancellation-policies`, `/privacy`, `/terms` (linked from the footer).
- **Performance & states:** calendar and lightbox load lazily (`next/dynamic`), the gallery supports keyboard and touch swipe, `next/image` uses explicit `sizes` everywhere; skeletons, empty states, error boundaries with `retry` and loading states cover home/search/listing/checkout/admin views.
- **Copy & pricing labels:** fee/tax labels come from the server quote (`PriceQuote.serviceFeePct` / `taxPct`), and all guest-facing stay times render as lowercase 12-hour IST labels (`1:00 pm`, `11:00 am`).

See [`dev/06-task-plan.md`](./dev/06-task-plan.md) Phase 8 for the full audit evidence.

## Demo credentials

Printed by `npm run db:seed`, which also creates 14 curated listings (12 published, 2 drafts) across Goa, Mumbai, Jaipur and Manali with ₹1,200–₹18,000 nightly prices, plus bookings, blocks and seasonal price overrides.

| Role    | Email                  | Password      |
| ------- | ---------------------- | ------------- |
| ADMIN   | `admin@rohouse.test`   | `Admin123!`   |
| MANAGER | `manager@rohouse.test` | `Manager123!` |
| OWNER   | `owner@rohouse.test`   | `Owner123!`   |
| GUEST   | `guest@rohouse.test`   | `Guest123!`   |
| GUEST   | `priya@rohouse.test`   | `Guest123!`   |

> These are local demo accounts only - never run the seed against production.

## Admin console

Sign in at `/admin/login` with an ADMIN or MANAGER account (`admin@rohouse.test` / `manager@rohouse.test`); OWNER and GUEST accounts are rejected for the admin console. Sessions are JWTs with an 8-hour lifetime, and failed sign-ins are rate limited (10 attempts per 10 minutes per IP). The console lives under `/admin` (dashboard, listings table, 8-step listing wizard, preview, bookings with filters/status facets and a booking drawer for confirm/complete/modify dates/cancel/manual booking creation, a drag-select availability calendar with block/unblock + per-listing `.ics` feeds, a grouped guests directory with search, and settings for profile + ADMIN-only workspace fees/GST/GSTIN/cancellation policy/notification email). Workspace fee/GST changes apply immediately to new public quotes and search results; blocked dates disappear from public availability/search on the next request. Listing photos uploaded in the wizard are written to `public/uploads/listings/<listingId>/` (`STORAGE_DRIVER=local`, the only driver implemented) and served through the `/uploads/[...path]` route handler - Next.js only serves `public/` files that existed at build time, so runtime uploads must go through that route. Every admin mutation writes an `audit_logs` row in the same transaction.

## Project structure

```
app/                 App Router — (marketing), (public), (admin), api/
components/          ui/ (shadcn) + domain components (listing, search, booking, assistant, admin)
lib/                 utils, constants, pricing, availability, db, auth, payments, ai/, storage
prisma/              schema.prisma, migrations/, seed.ts
tests/               unit/, integration/, e2e/
dev/                 planning & engineering docs
```

## Money, dates, locale

- **Money:** integer **paise** everywhere at rest; `formatINR()` renders `₹15,000` / `₹1,25,000` (`en-IN`). Never floats for currency.
- **Dates:** stay dates are calendar `DATE` strings (`YYYY-MM-DD`); nights = pure UTC day difference (`nightsBetween`).
- **Timezone:** storage in UTC; display in IST (`Asia/Kolkata`) via `formatDateIST` / `formatDateTimeIST`.
- **Phones:** normalized to E.164 `+91XXXXXXXXXX` via `normalizeIndianPhone`.
