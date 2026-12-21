# 02 — Architecture & Technical Design

## 1. Stack

| Layer             | Choice                                                                                               | Why                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Framework         | **Next.js 15 (App Router)**                                                                          | SSR for SEO-critical listing pages, server actions for mutations, one deploy target                     |
| Language          | **TypeScript (strict)**                                                                              | Domain safety on money/dates                                                                            |
| Styling           | **Tailwind CSS v4**                                                                                  | Speed + token consistency                                                                               |
| Components        | **shadcn/ui** (Radix primitives)                                                                     | Accessible dialogs, popovers, selects out of the box                                                    |
| Icons             | **lucide-react**                                                                                     | Consistent stroke icons                                                                                 |
| DB                | **PostgreSQL 16**                                                                                    | `daterange` + `EXCLUDE` constraints for double-booking prevention                                       |
| ORM               | **Prisma**                                                                                           | Typed client, migrations, seeding                                                                       |
| Auth              | **Auth.js (NextAuth v5)**                                                                            | Credentials + optional Google, role in JWT/session                                                      |
| Validation        | **Zod**                                                                                              | Shared client/server schemas                                                                            |
| Forms             | **react-hook-form + zodResolver**                                                                    | Wizard steps, good DX                                                                                   |
| Dates             | **date-fns** + `@date-fns/tz`                                                                        | Calendar math without timezone drift                                                                    |
| Calendar UI       | **react-day-picker** (customized) or custom grid                                                     | Range selection + disabled days                                                                         |
| Payments          | **Razorpay Orders + Checkout + webhooks** (UPI, cards, netbanking, wallets) behind `lib/payments.ts` | India-first: UPI is dominant; no card data touches our server; Stripe/PayU can slot in via adapter      |
| Email             | **Resend** (or console adapter in dev)                                                               | Simple transactional API                                                                                |
| Images            | local disk (dev) → **S3 `ap-south-1` / Cloudinary** (prod) via adapter                               | Swap without touching callers; low-latency for India                                                    |
| Locale            | **en-IN**, INR (₹), **Asia/Kolkata (IST)**, +91 phones                                               | India-first defaults everywhere                                                                         |
| Booking assistant | **Local LLM via Ollama** (`qwen2.5:7b-instruct`) + tool-calling; optional OpenAI-compatible fallback | Self-hosted, no API bill, answers from live DB via read-only tools (spec: `09-ai-booking-assistant.md`) |
| Tests             | **Vitest** (unit) + **Playwright** (E2E)                                                             | Pricing/availability + critical flows                                                                   |
| Charts            | **Recharts**                                                                                         | Dashboard KPIs                                                                                          |
| Deploy            | **Vercel + Neon/Supabase Postgres**                                                                  | Zero-config Next.js, managed DB                                                                         |

> **Locked:** Next.js + PostgreSQL was selected in `08-decisions-and-open-questions.md`, then revised to **India-first**: INR (₹), Indian launch cities (Goa, Mumbai, Jaipur, Manali), **Razorpay** test mode (UPI/cards), guest checkout, multi-manager admin.

---

## 2. System Context

```
┌──────────────┐        ┌─────────────────────────────┐        ┌──────────────┐
│  Guest       │──────▶ │  Next.js app (SSR + RSC)     │──────▶ │ PostgreSQL   │
│  (mobile/web)│        │  /app  public + /app/(admin) │        │  + Prisma    │
└──────────────┘        │  /app/api route handlers     │        └──────────────┘
                        └──────┬───────────┬───────────┘
┌──────────────┐               │           │
│  Admin       │───────────────┘           ├──▶ Razorpay (Orders, Checkout, webhook) — UPI/cards/netbanking
└──────────────┘                           ├──▶ Resend (email)
                                           ├──▶ S3 ap-south-1 / Cloudinary (media)
                                           └──▶ Ollama (local LLM, tool-calling) — booking assistant
```

**Rendering strategy**

- Public listing + search pages: server components, cached listing data with `revalidateTag('listings')`; availability is **never** cached.
- Admin: client-heavy, dynamic, `no-store`.
- Mutations: server actions for admin CRUD; route handlers for public booking + webhooks (needed for external callers).

---

## 3. Folder Structure

```
rohouse/
├─ app/
│  ├─ (marketing)/
│  │  ├─ page.tsx                    # home
│  │  └─ about/page.tsx
│  ├─ (public)/
│  │  ├─ search/page.tsx
│  │  ├─ listings/[slug]/page.tsx
│  │  ├─ book/[listingId]/page.tsx
│  │  ├─ booking/[reference]/page.tsx
│  │  └─ trips/lookup/page.tsx
│  ├─ (admin)/
│  │  └─ admin/
│  │     ├─ layout.tsx               # sidebar + guard
│  │     ├─ page.tsx                 # dashboard
│  │     ├─ listings/page.tsx
│  │     ├─ listings/new/page.tsx
│  │     ├─ listings/[id]/edit/page.tsx
│  │     ├─ listings/[id]/preview/page.tsx
│  │     ├─ bookings/page.tsx
│  │     ├─ calendar/page.tsx
│  │     ├─ guests/page.tsx
│  │     └─ settings/page.tsx
│  ├─ api/
│  │  ├─ listings/route.ts
│  │  ├─ listings/[id]/availability/route.ts
│  │  ├─ listings/[id]/price/route.ts
│  │  ├─ bookings/route.ts
│  │  ├─ payments/verify/route.ts
│  │  ├─ webhooks/razorpay/route.ts
│  │  ├─ assistant/chat/route.ts
│  │  └─ admin/**/route.ts
│  ├─ layout.tsx
│  ├─ globals.css
│  └─ sitemap.ts / robots.ts
├─ components/
│  ├─ ui/                            # shadcn primitives
│  ├─ layout/                        # header, footer, mobile nav
│  ├─ listing/                       # card, gallery, amenities, host card
│  ├─ search/                        # filter bar, filter sheet, sort
│  ├─ booking/                       # calendar, price panel, guest form
│  ├─ assistant/                     # Ask RoHouse widget, chat messages, chips
│  └─ admin/                         # sidebar, data table, kpi card, wizard
├─ lib/
│  ├─ db.ts                          # Prisma singleton
│  ├─ auth.ts                        # NextAuth config + guards
│  ├─ pricing.ts                     # pure functions (unit tested)
│  ├─ availability.ts                # overlap + range helpers (unit tested)
│  ├─ validation/                    # zod schemas
│  ├─ payments.ts                    # provider adapter (razorpay default)
│  ├─ razorpay.ts
│  ├─ email/
│  ├─ storage.ts                     # upload adapter
│  ├─ ai/                            # provider, tools, prompt, knowledge, agent
│  └─ utils.ts
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts
├─ tests/
│  ├─ unit/                          # pricing, availability
│  └─ e2e/                           # playwright
├─ public/
└─ .env.example
```

---

## 4. Critical Modules

### `lib/pricing.ts` — pure, deterministic

```ts
type PriceInput = {
  nightly: { date: string; pricePaise: number }[]; // one entry per night, paise
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  adults: number;
  children: number;
  serviceFeePct: number; // 12
  taxPct: number; // 0
  weeklyDiscountPct?: number;
  monthlyDiscountPct?: number;
};
export function calculatePrice(input: PriceInput): PriceBreakdown;
```

- No I/O, no `Date` mutation, no floats for money. All amounts are integer **paise** (INR).
- Same function used by the public price panel, the booking API, and the admin manual booking. **One source of truth.**

### `lib/payments.ts` — provider adapter (Razorpay default)

```ts
interface PaymentProvider {
  createOrder(input: {
    bookingId: string;
    amountPaise: number;
    currency: "INR";
    receipt: string;
  }): Promise<{ orderId: string }>;
  verifyCheckoutSignature(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean;
  verifyWebhook(rawBody: string, signature: string): WebhookEvent;
}
```

- `createOrder` → Razorpay Orders API (`amount` in paise, `currency: 'INR'`).
- Client opens Razorpay Checkout (`key_id` public, `order_id`, prefill from guest form, `theme.color` = terracotta).
- On success handler → POST `/api/payments/verify` → HMAC SHA256 check → booking `CONFIRMED` + `PAID`.
- Webhook `/api/webhooks/razorpay` (`payment.captured`, `payment.failed`, `refund.processed`) is the source of truth; handler idempotent and tolerant of out-of-order delivery.
- Switching provider = new adapter + env change; booking API untouched.

### `lib/availability.ts`

```ts
type DateRange = { checkIn: string; checkOut: string }; // half-open [checkIn, checkOut)

overlaps(a: DateRange, b: DateRange): boolean;
isAvailable(
  listing: { minNights; maxNights; advanceNoticeDays; maxGuests },
  bookings: { checkIn; checkOut; status; expiresAt? }[],
  blocks: { startDate; endDate }[],
  range: DateRange,
  options?: { now?: Date; guests?: number },
): { ok: true } | { ok: false; reason: AvailabilityReason };
getUnavailableDates(bookings, blocks, from, to, options?): string[]; // YYYY-MM-DD
getUnavailableDayMap(bookings, blocks, from, to, options?): Map<string, "BOOKED" | "BLOCKED">;
```

- Pure range math (IST `today`, `PENDING` holds active only until `expiresAt`, checkout day free); the DB call lives in the route handler.
- Implemented in `lib/availability.ts`; see `tests/unit/availability.test.ts` (26 cases, 100% coverage).

### Booking transaction (double-booking protection)

```ts
await prisma.$transaction(
  async (tx) => {
    await tx.$executeRaw`SELECT id FROM listings WHERE id = ${id} FOR UPDATE`; // serialize per listing
    const conflicts = await tx.booking.count({
      where: {
        listingId,
        status: { in: ["PENDING", "CONFIRMED"] },
        checkIn: { lt: checkOut },
        checkOut: { gt: checkIn },
      },
    });
    const blocked = await tx.listingBlock.count({
      where: { listingId, startDate: { lt: checkOut }, endDate: { gt: checkIn } },
    });
    if (conflicts || blocked) throw new ConflictError("DATE_UNAVAILABLE");
    return tx.booking.create({
      data: { ...data, status: "PENDING", expiresAt: addMinutes(new Date(), 15) },
    });
  },
  { isolationLevel: "Serializable" },
);
```

Plus a DB-level backstop:

```sql
ALTER TABLE bookings ADD CONSTRAINT no_overlap
EXCLUDE USING gist (
  listing_id WITH =,
  daterange(check_in, check_out, '[)') WITH &&
) WHERE (status IN ('PENDING','CONFIRMED'));
```

> Requires `btree_gist`. Prisma can't express this — add it in a hand-written migration.

### Expiring holds

- `expires_at` on `PENDING` bookings.
- A lightweight cleanup runs on availability reads (`DELETE/UPDATE ... WHERE status='PENDING' AND expires_at < now()`) or via Vercel Cron every 5 min.

---

## 5. Auth & Authorization

- Session strategy: JWT (fast edge middleware) with `role` and `userId` claims.
- `middleware.ts` protects `/admin/**` and `/api/admin/**` by presence + role.
- **Second layer:** every server action / route handler calls `requireRole(['MANAGER','ADMIN'])`. Middleware alone is not enough.
- Owner scoping: `listing.manager_id`; `OWNER` sees only assigned listings.
- Rate limiting on `/api/bookings` and `/api/auth/*` (in-memory or Upstash in prod).

---

## 6. Environment Variables (`.env.example`)

```dotenv
# Database
DATABASE_URL="postgresql://user:pass@localhost:5432/rohouse?schema=public"

# Auth
AUTH_SECRET="generate-with-openssl-rand-base64-32"
AUTH_URL="http://localhost:3000"

# App
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NEXT_PUBLIC_CURRENCY="INR"
NEXT_PUBLIC_LOCALE="en-IN"
APP_TIMEZONE="Asia/Kolkata"
DEFAULT_SERVICE_FEE_PCT="12"
DEFAULT_TAX_PCT="0"             # GST slabs to be configured before launch

# Payments — Razorpay (test)
PAYMENT_PROVIDER="razorpay"     # razorpay | stripe (adapter)
RAZORPAY_KEY_ID="rzp_test_..."
RAZORPAY_KEY_SECRET="..."
RAZORPAY_WEBHOOK_SECRET="..."
NEXT_PUBLIC_RAZORPAY_KEY_ID="rzp_test_..."

# Email
RESEND_API_KEY=""
EMAIL_FROM="bookings@rohouse.test"

# Media
STORAGE_DRIVER="local"          # local | s3
S3_BUCKET=""
S3_REGION="ap-south-1"
S3_ACCESS_KEY_ID=""
S3_SECRET_ACCESS_KEY=""

# Booking assistant — local LLM (see 09-ai-booking-assistant.md)
ASSISTANT_ENABLED="true"
LLM_PROVIDER="ollama"           # ollama | openai-compatible
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="qwen2.5:7b-instruct"
OLLAMA_TIMEOUT_MS="20000"
ASSISTANT_MAX_TOOL_CALLS="4"
ASSISTANT_MAX_OUTPUT_TOKENS="600"
ASSISTANT_RATE_LIMIT_PER_10MIN="20"
# Optional hosted fallback (only if LLM_PROVIDER=openai-compatible)
OPENAI_COMPAT_BASE_URL=""
OPENAI_COMPAT_API_KEY=""
OPENAI_COMPAT_MODEL=""
```

---

## 7. Performance & Caching

| Concern        | Approach                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------- |
| Listing images | `next/image`, AVIF/WebP, `sizes`, blur placeholder, lazy below fold                               |
| Listing detail | RSC + `unstable_cache` keyed by slug, invalidated via `revalidateTag` on publish/edit             |
| Availability   | Always dynamic, `Cache-Control: no-store`                                                         |
| Search         | Server-side query with indexes; 24 results/page; optional Redis cache keyed by filter hash (v1.1) |
| Admin tables   | Server pagination + `nuqs`-style URL state; no client-side full loads                             |
| Fonts          | `next/font` self-hosted, `display: swap`                                                          |
| Bundle         | Route-level splitting; calendar and gallery lazy-loaded via `dynamic()`                           |

**DB indexes**

- `bookings(listing_id, check_in, check_out)` — availability queries
- `bookings(status, expires_at)` — hold cleanup
- `listings(status, city)` — search
- `listing_blocks(listing_id, start_date, end_date)`
- `listing_images(listing_id, position)`
- GIN/trigram on `listings.city`, `listings.title` if fuzzy search is wanted

---

## 8. Security Checklist

- [ ] All admin routes double-guarded (middleware + handler)
- [ ] Zod validation on every request body and query param
- [ ] No price or availability computed from client input — server recomputes from DB
- [ ] Razorpay webhook signature verified (`X-Razorpay-Signature`, HMAC SHA256); handlers idempotent by event id + booking status check; amounts re-verified against the stored order before confirming
- [ ] Uploads: MIME + size validation, randomized filenames, no SVG
- [ ] Argon2id password hashing; login rate limited
- [ ] CSRF: server actions are protected by Next.js; route handlers use same-origin + token where needed
- [ ] Security headers (CSP, HSTS, X-Frame-Options, Referrer-Policy) via `next.config`
- [ ] PII (guest email/phone) never logged
- [ ] Assistant uses read-only tools only, enforces booking identity (reference + email/session), redacts PII before storing chat logs, and is rate limited (details in `09-ai-booking-assistant.md` §7)
- [ ] `.env` git-ignored; `.env.example` kept current

---

## 9. Error Model

```ts
type AppError = {
  code:
    | "VALIDATION_ERROR"
    | "DATE_UNAVAILABLE"
    | "MIN_NIGHTS"
    | "MAX_GUESTS"
    | "NOT_FOUND"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "CONFLICT"
    | "PAYMENT_FAILED"
    | "RATE_LIMITED"
    | "INTERNAL";
  message: string; // human, safe to show
  details?: Record<string, unknown>;
};
```

- API returns `{ error: AppError }` with proper HTTP status.
- UI maps codes to friendly messages + a next action (e.g. "Show nearest available dates").

---

## 10. Observability

- Structured logs (`pino`) with request id, route, duration, status.
- Sentry (optional) for exceptions.
- `audit_logs` for all admin mutations.
- Health endpoint `/api/health` → DB ping.
