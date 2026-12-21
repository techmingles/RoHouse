# RoHouse — Development Documentation

This folder is the **planning and engineering handbook** for RoHouse. It is the reference the build will follow once development is approved.

**Status:** 🟢 Phases 0–3 complete — project setup, data layer, public shell & listings, and search & filters. Next.js 16 app with RoHouse tokens, fonts, utils and tooling; Prisma schema, migrations with DB exclusion constraints + search indexes, idempotent seed (Goa / Mumbai / Jaipur / Manali listings), and 123 unit tests covering utils, pricing, availability, password hashing and search URL state. Phase 2 added the public `(marketing)` / `(public)` route-group shell (header, mobile menu, footer), home page (hero, `SearchBar`, featured grid, destination tiles, trust strip, how-it-works), `ListingCard` / `ListingGrid` / skeletons, public listing + availability APIs, the `/listings/[slug]` detail page (gallery + lightbox, host card, facts, amenities, keyboard-accessible availability calendar, client-computed ₹ price panel, fixed mobile reserve bar, similar stays), per-listing SEO (metadata, OG/Twitter image route, JSON-LD `VacationRental` + breadcrumbs), `sitemap.xml`, `robots.txt`, and 404/error boundaries. Phase 3 wired the `SearchBar` to `/search`, added the shared desktop `FilterSidebar` + mobile `FilterSheet` form (price, type, rooms, amenities), server-side filtering/sorting/pagination with URL-canonical state, removable filter chips, empty / out-of-range / invalid-query states, and search indexes verified with `EXPLAIN ANALYZE`. `lint` / `typecheck` / `test` / `format:check` / `build` all green. Next up: Phase 4 (booking engine + Razorpay). See `06-task-plan.md` and [`../README.md`](../README.md).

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
