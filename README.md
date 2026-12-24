# RoHouse

**Find your next stay.** An India-first short-term vacation rental marketplace — verified apartments, villas and lofts across Goa, Mumbai, Jaipur and Manali — with transparent ₹ pricing, live availability, a property-manager console, and a self-hosted AI booking assistant.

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
| 7     | AI booking assistant (local Ollama model)                                  | ⏳ Next |
| 8     | Polish & hardening                                                         | ⏳      |
| 9     | Tests & deployment                                                         | ⏳      |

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

| Variable                                      | Notes                                                                                                                                               |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                | PostgreSQL connection string                                                                                                                        |
| `AUTH_SECRET` / `AUTH_URL`                    | Auth.js v5 session config                                                                                                                           |
| `NEXT_PUBLIC_CURRENCY` / `NEXT_PUBLIC_LOCALE` | `INR` / `en-IN`                                                                                                                                     |
| `APP_TIMEZONE`                                | `Asia/Kolkata`                                                                                                                                      |
| `RAZORPAY_*`                                  | Razorpay test/live keys + webhook secret (placeholder keys run built-in mock checkout; emails/confirmations go to `dev-mail/` when Resend is unset) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL`            | Local LLM for the booking assistant (`qwen2.5:7b-instruct`)                                                                                         |
| `ASSISTANT_ENABLED`                           | Toggle the assistant without redeploying code                                                                                                       |
| `STORAGE_DRIVER`                              | `local` (dev) or `s3` (prod)                                                                                                                        |

## Local AI assistant (Ollama)

```bash
ollama pull qwen2.5:7b-instruct
ollama serve        # http://localhost:11434
```

Set `ASSISTANT_ENABLED=true` and `LLM_PROVIDER=ollama` in `.env.local`. In production, run Ollama on a small GPU/CPU VM or container and point `OLLAMA_BASE_URL` at it over HTTPS (serverless platforms like Vercel cannot run Ollama in-process). An OpenAI-compatible fallback is supported via `LLM_PROVIDER=openai-compatible`.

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
