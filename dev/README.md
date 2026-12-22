# RoHouse — Development Documentation

This folder is the **planning and engineering handbook** for RoHouse. It is the reference the build will follow once development is approved.

**Status:** 🟢 Phases 0–5 complete — project setup, data layer, public shell & listings, search & filters, booking engine + payments, and admin auth & listings CRUD. Next.js 16 app with RoHouse tokens, fonts, utils and tooling; Prisma schema, 4 migrations with DB exclusion constraints, search indexes and payment webhook events, idempotent seed (Goa / Mumbai / Jaipur / Manali listings), and 250 unit tests covering utils, pricing, availability, password hashing, search URL state, the booking engine (quotes, policy, validation, `.ics`, Razorpay/mock payments, rate limits/idempotency) and admin validation, form conversion, dashboard stats and image sniffing. Phases 2–3 built the public `(marketing)` / `(public)` shell, home page, listing grid, `/listings/[slug]` detail page (gallery, host, calendar, price panel, mobile reserve bar, JSON-LD, OG/Twitter, sitemap/robots, 404/error boundaries), and `/search` with URL-canonical server-side filtering, sorting, pagination and empty/invalid states. Phase 4 added the live booking flow: `DateRangePicker`/`GuestStepper` + price panel, `POST /api/listings/:slug/price` (server-authoritative quotes with 409 alternatives), `POST /api/bookings` (serializable transaction + row lock + exclusion constraint, 15-minute PENDING holds, idempotency, rate limits), `lib/payments.ts` + `lib/razorpay.ts` (built-in mock/test checkout when keys are placeholders; real Razorpay Orders + Checkout when test keys are set), `/book/[listingId]` checkout (guest form, +91 phone, policy checkbox, 409 conflict UX with alternative dates), `/booking/[reference]` confirmation page + `.ics` download, guest lookup `/trips/lookup`, `POST /api/payments/verify` + `/api/webhooks/razorpay` (captured/failed/refund, signature check, event dedupe), lazy + cron expiry of stale holds (`GET /api/cron/expire-holds`), self-cancel per policy with refund eligibility, and booking received/confirmed/cancelled emails (Resend or console adapter → `dev-mail/`). Phase 5 added the admin console: Auth.js v5 credentials sign-in restricted to ADMIN/MANAGER with scrypt hashes, 8h JWT sessions and per-IP rate limiting (`invalid_credentials` / `not_authorised` / `rate_limited`), `proxy.ts` + `requireRole()`/`requireAdminPage()` guards, the `/admin` shell (sidebar, topbar, mobile nav), dashboard KPIs/revenue/occupancy/check-ins from `GET /api/admin/stats`, the listings table with status/search/city filters and Publish/Unpublish/Duplicate/Archive-Delete actions, the 8-step `ListingWizard` with per-step validation, seasonal price overrides and 1.5 s autosave, `ImageUploader` (drag-drop, cover/reorder, alt text, delete) on the local storage driver served via `app/uploads/[...path]/route.ts`, publish checklist + 422 `details.fields` gating, duplicate-as-draft, bookings-aware archive vs hard delete, read-only preview mode, and `audit_logs` writes in the same transaction for every mutation. `lint` / `typecheck` / `test` / `format:check` / `build` all green (32-check `next start` smoke + browser pass). Next up: Phase 6 (admin bookings & calendar). See `06-task-plan.md` and [`../README.md`](../README.md).

## Documents

| File                                                                         | Purpose                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [`01-product-spec.md`](./01-product-spec.md)                                 | Product scope, personas, feature list, user flows, business rules        |
| [`02-architecture.md`](./02-architecture.md)                                 | Stack, system design, folder structure, environment, integrations        |
| [`03-database-schema.md`](./03-database-schema.md)                           | Full schema, constraints, indexes, Prisma model draft, seed plan         |
| [`04-api-spec.md`](./04-api-spec.md)                                         | Endpoints, request/response contracts, error codes, auth rules           |
| [`05-ui-design-system.md`](./05-ui-design-system.md)                         | Design tokens, component inventory, page layouts, responsive rules, a11y |
| [`06-task-plan.md`](./06-task-plan.md)                                       | Phased milestones with granular, checkable tasks and estimates           |
| [`07-testing-deployment.md`](./07-testing-deployment.md)                     | Test strategy, QA checklist, environments, CI/CD, launch checklist       |
| [`08-decisions-and-open-questions.md`](./08-decisions-and-open-questions.md) | Locked decisions (ADRs), risks, pre-launch inputs needed from the owner  |
| [`09-ai-booking-assistant.md`](./09-ai-booking-assistant.md)                 | Local-LLM "Ask RoHouse" assistant: tools, guardrails, deployment, tests  |

The master build prompt lives at [`../prompt.md`](../prompt.md).

## How development will run

1. Decisions are locked in `08-decisions-and-open-questions.md` (India-first defaults selected by the planner).
2. You say **"ok"** to start.
3. Development proceeds **phase by phase** from `06-task-plan.md`, each phase ending in a green build and a short demo summary.
4. These docs are updated whenever implementation diverges from the plan.

## At a glance

- **Product:** India-first short-term rental marketplace (Goa, Mumbai, Jaipur, Manali) + admin console + AI booking assistant
- **Stack:** Next.js (App Router) · TypeScript · Tailwind + shadcn/ui · PostgreSQL + Prisma · Auth.js · **Razorpay** (test mode) · **Ollama** local LLM (`qwen2.5:7b-instruct`)
- **Money & locale:** INR (₹) in integer paise, `en-IN` formatting, IST, +91 phones
- **Core risk:** double bookings and price correctness → solved with DB exclusion constraints + a single tested pricing module
- **Assistant risk:** data leakage → solved with read-only tool-calling (no raw SQL) + reference/email identity checks + redacted logs
- **Timeline estimate:** ~9 phases, ~5–6 weeks of focused build for a single developer
