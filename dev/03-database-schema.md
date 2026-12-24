# 03 — Database Schema

PostgreSQL 16. **India-first:** all money is **integer paise** (₹1 = 100 paise), currency `INR`. All stay dates are `DATE` (no timezone). Timestamps are `timestamptz` (rendered in IST, `Asia/Kolkata`).

---

## 1. ERD (text)

```
users ─┬─< bookings >─ listings
       │                  │
       ├─< reviews >──────┤
       │                  ├─< listing_images
       │                  ├─< listing_amenities >─ amenities
       │                  ├─< listing_blocks
       │                  └─< price_overrides
       ├─< audit_logs
       ├─< assistant_conversations >─ assistant_messages
       └── workspace_settings (singleton: id = 'default')
```

- `listings.manager_id → users.id` (MANAGER/ADMIN who owns the listing)
- `bookings.guest_id → users.id` (nullable — guest checkout allowed)
- `reviews` is v1.1 but the table is created now to avoid a later migration.
- Assistant tables are append-only logs (see `09-ai-booking-assistant.md`).

---

## 2. Enums

```sql
CREATE TYPE user_role        AS ENUM ('GUEST','OWNER','MANAGER','ADMIN');
CREATE TYPE listing_status   AS ENUM ('DRAFT','PUBLISHED','ARCHIVED');
CREATE TYPE property_type    AS ENUM ('APARTMENT','STUDIO','VILLA','HOUSE','ROOM','LOFT');
CREATE TYPE block_reason     AS ENUM ('BLOCK','MAINTENANCE','OWNER_STAY');
CREATE TYPE booking_status   AS ENUM ('PENDING','CONFIRMED','CANCELLED','COMPLETED');
CREATE TYPE payment_status   AS ENUM ('UNPAID','PAID','REFUNDED','PARTIALLY_REFUNDED','FAILED');
CREATE TYPE payment_provider AS ENUM ('RAZORPAY','STRIPE','MANUAL');
CREATE TYPE cancellation_policy AS ENUM ('FLEXIBLE','MODERATE','STRICT');
```

---

## 3. Tables

### users

| column                  | type                               | notes                                                                     |
| ----------------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| id                      | uuid PK                            | `gen_random_uuid()`                                                       |
| name                    | text not null                      |                                                                           |
| email                   | citext unique not null             | lowercased                                                                |
| password_hash           | text null                          | null for guest-only records                                               |
| role                    | user_role not null default 'GUEST' |                                                                           |
| avatar_url              | text                               |                                                                           |
| phone                   | text                               | Indian mobile, stored E.164 `+91XXXXXXXXXX`, validated `^\+91[6-9]\d{9}$` |
| timezone                | text default 'Asia/Kolkata'        |                                                                           |
| created_at / updated_at | timestamptz                        |                                                                           |

Indexes: `unique(email)`, `(role)`.

### listings

| column                  | type                                            | notes                                        |
| ----------------------- | ----------------------------------------------- | -------------------------------------------- |
| id                      | uuid PK                                         |                                              |
| slug                    | text unique not null                            | `goa-anjuna-sunlit-2bhk`                     |
| title                   | text not null                                   |                                              |
| description             | text not null                                   |                                              |
| property_type           | property_type not null                          |                                              |
| status                  | listing_status not null default 'DRAFT'         |                                              |
| manager_id              | uuid FK users                                   |                                              |
| is_featured             | boolean default false                           | home page curation                           |
| address_line            | text                                            | hidden publicly until booking confirmed      |
| city                    | text not null                                   | Goa / Mumbai / Jaipur / Manali               |
| region                  | text                                            | e.g. `North Goa`                             |
| country                 | text not null default 'IN'                      | ISO-2                                        |
| postal_code             | text                                            | PIN code                                     |
| neighborhood            | text                                            | e.g. Anjuna, Bandra West, Old Manali         |
| latitude / longitude    | numeric(9,6)                                    | approximate pin (area-level, not exact door) |
| max_guests              | int not null check (max_guests > 0)             |                                              |
| bedrooms                | int not null default 1                          |                                              |
| beds                    | int not null default 1                          |                                              |
| bathrooms               | numeric(3,1) not null default 1                 |                                              |
| base_price_paise        | int not null check (base_price_paise > 0)       |                                              |
| cleaning_fee_paise      | int not null default 0                          |                                              |
| extra_guest_fee_paise   | int not null default 0                          |                                              |
| included_guests         | int not null default 2                          | guests covered before extra fee              |
| currency                | char(3) not null default 'INR'                  |                                              |
| weekly_discount_pct     | int default 0                                   | 0–50                                         |
| monthly_discount_pct    | int default 0                                   | 0–50                                         |
| min_nights              | int not null default 1                          |                                              |
| max_nights              | int not null default 365                        |                                              |
| advance_notice_days     | int not null default 1                          |                                              |
| check_in_time           | time default '13:00'                            | IST                                          |
| check_out_time          | time default '11:00'                            | IST                                          |
| instant_book            | boolean default false                           |                                              |
| cancellation_policy     | cancellation_policy not null default 'MODERATE' |                                              |
| rating_avg              | numeric(2,1)                                    | denormalized from reviews                    |
| review_count            | int default 0                                   |                                              |
| created_at / updated_at | timestamptz                                     |                                              |

Indexes: `unique(slug)`, `(status, city)`, `(manager_id)`, `(is_featured)`.

### listing_images

| column         | type                                 | notes                       |
| -------------- | ------------------------------------ | --------------------------- |
| id             | uuid PK                              |                             |
| listing_id     | uuid FK → listings on delete cascade |                             |
| url            | text not null                        |                             |
| alt            | text                                 |                             |
| width / height | int                                  | for layout shift prevention |
| position       | int not null default 0               |                             |
| is_cover       | boolean default false                |                             |

Partial unique index: `CREATE UNIQUE INDEX one_cover_per_listing ON listing_images(listing_id) WHERE is_cover;`
Index: `(listing_id, position)`.

### amenities

| column   | type        | notes                                                                                                                                                                   |
| -------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id       | serial PK   |                                                                                                                                                                         |
| key      | text unique | `wifi`, `kitchen`, `ac`, `pool`, `parking`, `washer`, `workspace`, `pet_friendly`, `tv`, `heating`, `elevator`, `balcony`, `gym`, `breakfast`, `power_backup`, `geyser` |
| label    | text        | "Wi-Fi", "Power backup"                                                                                                                                                 |
| icon     | text        | lucide icon name                                                                                                                                                        |
| category | text        | `essentials`, `features`, `safety`, `accessibility`                                                                                                                     |

> `power_backup` and `geyser` added as India-relevant amenities.

### listing_amenities

`listing_id uuid`, `amenity_id int`, PK `(listing_id, amenity_id)`.

### listing_blocks

| column     | type                         | notes     |
| ---------- | ---------------------------- | --------- |
| id         | uuid PK                      |           |
| listing_id | uuid FK on delete cascade    |           |
| start_date | date not null                | inclusive |
| end_date   | date not null                | exclusive |
| reason     | block_reason default 'BLOCK' |           |
| note       | text                         |           |
| created_by | uuid FK users                |           |
| created_at | timestamptz                  |           |

Constraints: `check (end_date > start_date)`.
Index: `(listing_id, start_date, end_date)`.
Exclusion constraint to prevent overlapping blocks:

```sql
ALTER TABLE listing_blocks ADD CONSTRAINT blocks_no_overlap
EXCLUDE USING gist (listing_id WITH =, daterange(start_date, end_date, '[)') WITH &&);
```

### bookings

| column                      | type                                         | notes                                     |
| --------------------------- | -------------------------------------------- | ----------------------------------------- |
| id                          | uuid PK                                      |                                           |
| reference                   | text unique not null                         | `RH-7F3K9Q`                               |
| listing_id                  | uuid FK → listings restrict                  |                                           |
| guest_id                    | uuid FK → users null                         |                                           |
| guest_name                  | text not null                                |                                           |
| guest_email                 | citext not null                              |                                           |
| guest_phone                 | text                                         | E.164 `+91…`                              |
| check_in                    | date not null                                |                                           |
| check_out                   | date not null                                |                                           |
| nights                      | int not null                                 | generated on write                        |
| adults / children / infants | int not null default 1/0/0                   |                                           |
| nightly_total_paise         | int not null                                 | sum after discounts                       |
| cleaning_fee_paise          | int not null                                 | snapshot                                  |
| extra_guest_fee_paise       | int not null default 0                       |                                           |
| service_fee_paise           | int not null                                 | snapshot                                  |
| tax_paise                   | int not null default 0                       | GST snapshot                              |
| total_paise                 | int not null                                 | snapshot                                  |
| currency                    | char(3) not null default 'INR'               | snapshot                                  |
| status                      | booking_status default 'PENDING'             |                                           |
| payment_status              | payment_status default 'UNPAID'              |                                           |
| payment_provider            | payment_provider not null default 'RAZORPAY' | `MANUAL` for admin phone/offline bookings |
| payment_order_id            | text                                         | Razorpay order id (`order_…`)             |
| payment_id                  | text                                         | Razorpay payment id (`pay_…`)             |
| notes                       | text                                         | internal                                  |
| source                      | text default 'WEB'                           | `WEB` / `MANUAL`                          |
| expires_at                  | timestamptz                                  | PENDING hold expiry (15 min)              |
| cancelled_at                | timestamptz                                  |                                           |
| cancellation_reason         | text                                         |                                           |
| created_at / updated_at     | timestamptz                                  |                                           |

Constraints:

- `check (check_out > check_in)`
- `check (nights = check_out - check_in)`
- `check (adults + children > 0)`
- `check (total_paise = nightly_total_paise + cleaning_fee_paise + extra_guest_fee_paise + service_fee_paise + tax_paise)`
- `check (currency = 'INR')` for v1

**Double-booking prevention (DB backstop):**

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
EXCLUDE USING gist (
  listing_id WITH =,
  daterange(check_in, check_out, '[)') WITH &&
) WHERE (status IN ('PENDING','CONFIRMED'));
```

Indexes: `(listing_id, check_in, check_out)`, `(status, expires_at)`, `(guest_email)`, `(reference)`, `(payment_order_id)`.

> Note: because `PENDING` holds are also excluded, an abandoned checkout blocks dates for at most 15 minutes (see `expires_at` cleanup).

### price_overrides

| column              | type                      | notes                       |
| ------------------- | ------------------------- | --------------------------- |
| id                  | uuid PK                   |                             |
| listing_id          | uuid FK on delete cascade |                             |
| start_date          | date                      | inclusive                   |
| end_date            | date                      | exclusive                   |
| nightly_price_paise | int not null              | e.g. Diwali / New Year peak |
| min_nights          | int                       | optional override           |

Constraint: `check (end_date > start_date)`.
Overrides may overlap in v1; resolution = **last created wins per night**. Documented and tested.

### reviews (v1.1, table created now)

`id, booking_id unique FK, listing_id FK, guest_id FK, rating int check 1–5, comment text, created_at`.
Trigger/after-insert job updates `listings.rating_avg` and `review_count`.

### audit_logs

`id, actor_id, action text, entity text, entity_id uuid, metadata jsonb, ip inet, created_at`.
Index: `(entity, entity_id, created_at desc)`.

### workspace_settings

Single-row global configuration (Phase 6 migration `20261224000000_workspace_settings`); the row id is fixed to `'default'` and the app's `getWorkspaceSettings()` falls back to the same defaults when no row exists yet.

| column                       | type                       | notes                                                      |
| ---------------------------- | -------------------------- | ---------------------------------------------------------- |
| id                           | text PK                    | always `'default'` (singleton)                             |
| service_fee_pct              | int not null default 12    | check 0–50; added to new guest quotes                      |
| tax_pct                      | int not null default 0     | check 0–100; GST applied after service fee                 |
| gstin                        | text null                  | optional 15-char Indian GSTIN (`^[0-9]{2}[A-Z]{5}…`)       |
| default_cancellation_policy  | cancellation_policy        | default `MODERATE`; inherited by new stays                 |
| notification_email           | text null                  | optional internal inbox for new bookings/cancellations      |
| timezone                     | text not null              | default `Asia/Kolkata`                                     |
| currency                     | char(3) not null           | default `INR`; check `= 'INR'`                             |
| updated_by                   | uuid null                  | admin user who last saved workspace settings               |
| created_at / updated_at      | timestamptz                |                                                            |

Only `ADMIN` users can change workspace fields (`PATCH /api/admin/settings` returns 403 for `MANAGER`); every admin can update their own profile. Workspace saves upsert this row and write `settings.updated` audit rows.

### assistant_conversations

| column                  | type               | notes                                            |
| ----------------------- | ------------------ | ------------------------------------------------ |
| id                      | uuid PK            |                                                  |
| session_key             | text not null      | anonymous browser session id (hashed) or user id |
| user_id                 | uuid FK users null | if signed in                                     |
| channel                 | text default 'WEB' | `WEB` / `ADMIN`                                  |
| created_at / updated_at | timestamptz        |                                                  |

### assistant_messages

| column          | type                      | notes                                                                               |
| --------------- | ------------------------- | ----------------------------------------------------------------------------------- |
| id              | uuid PK                   |                                                                                     |
| conversation_id | uuid FK on delete cascade |                                                                                     |
| role            | text not null             | `USER` / `ASSISTANT` / `TOOL`                                                       |
| content         | text not null             | redacted if it contains PII before persistence? v1: stored as-is, admin-only access |
| tool_name       | text                      | when role = TOOL                                                                    |
| tool_args       | jsonb                     | **redacted**: email/phone masked before storage                                     |
| created_at      | timestamptz               |                                                                                     |

Index: `(conversation_id, created_at)`.

---

## 4. Prisma Draft (`prisma/schema.prisma` excerpt)

```prisma
model Listing {
  id                 String           @id @default(uuid()) @db.Uuid
  slug               String           @unique
  title              String
  description        String
  propertyType       PropertyType
  status             ListingStatus    @default(DRAFT)
  managerId          String?          @db.Uuid
  isFeatured         Boolean          @default(false)
  addressLine        String?
  city               String
  region             String?
  country            String           @default("IN")
  postalCode         String?
  neighborhood       String?
  latitude           Decimal?         @db.Decimal(9, 6)
  longitude          Decimal?         @db.Decimal(9, 6)
  maxGuests          Int
  bedrooms           Int              @default(1)
  beds               Int              @default(1)
  bathrooms          Decimal          @default(1) @db.Decimal(3, 1)
  basePricePaise     Int
  cleaningFeePaise   Int              @default(0)
  extraGuestFeePaise Int              @default(0)
  includedGuests     Int              @default(2)
  currency           String           @default("INR") @db.Char(3)
  weeklyDiscountPct  Int              @default(0)
  monthlyDiscountPct Int              @default(0)
  minNights          Int              @default(1)
  maxNights          Int              @default(365)
  advanceNoticeDays  Int              @default(1)
  checkInTime        String           @default("13:00")
  checkOutTime       String           @default("11:00")
  instantBook        Boolean          @default(false)
  cancellationPolicy CancellationPolicy @default(MODERATE)
  ratingAvg          Decimal?         @db.Decimal(2, 1)
  reviewCount        Int              @default(0)
  createdAt          DateTime         @default(now())
  updatedAt          DateTime         @updatedAt

  images    ListingImage[]
  amenities ListingAmenity[]
  blocks    ListingBlock[]
  bookings  Booking[]
  overrides PriceOverride[]
  manager   User?        @relation("ManagedListings", fields: [managerId], references: [id])

  @@index([status, city])
  @@map("listings")
}
```

Remaining models follow the table definitions above. The two `EXCLUDE` constraints and the partial unique index are added in a **hand-written SQL migration** after the generated one.

---

## 5. Seed Plan (`prisma/seed.ts`)

- **Users:** 1 admin (`admin@rohouse.test` / `Admin123!`), 1 manager, 1 owner, 2 guests with `+91` phones.
- **Amenities:** the 16 keys above.
- **Listings:** 12 published + 2 drafts across **Goa, Mumbai, Jaipur, Manali**.
  - **Goa (4):** Casa Anjuna — Sunlit 2BHK near Vagator (`APARTMENT`), Assagao Portuguese Villa (`VILLA`), Panjim Riverside Studio (`STUDIO`), Anjuna Party Pad (`APARTMENT`).
  - **Mumbai (3):** Bandra Bandstand Sea-View Studio (`STUDIO`), Andheri West 2BHK near Metro (`APARTMENT`), Colaba Heritage Loft (`LOFT`).
  - **Jaipur (3):** Civil Lines Haveli Suite (`ROOM`), C-Scheme Modern 2BHK (`APARTMENT`), Amer Road Heritage Courtyard Home (`HOUSE`).
  - **Manali (2):** Old Manali Wooden Chalet (`VILLA`), Aleo Cozy Loft with Valley View (`LOFT`).
  - Each: 5–8 images (Unsplash India/rental URLs), 4–8 amenities (incl. `power_backup`, `geyser` where apt), realistic descriptions, prices **₹1,200–₹18,000/night** (e.g., base ₹2,500 = `250000` paise; cleaning ₹500–₹1,500).
  - Two listings with `weeklyDiscountPct: 10`, one with `monthlyDiscountPct: 20`.
  - Three listings with `price_overrides` for a festive long weekend / Diwali week (e.g., ₹3,200/night = `320000` paise).
  - Policies mixed: mostly `MODERATE`, one `FLEXIBLE`, one `STRICT`.
- **Bookings:** ~20 spread over the past 3 months and next 2 months, statuses mixed; 2 upcoming `PENDING` with future `expires_at`; 1 cancelled (dates free). Uses `payment_provider: 'RAZORPAY'` for web bookings, `MANUAL` for phone bookings.
- **Blocks:** maintenance blocks on 2 listings.
- Idempotent (`upsert` by natural keys) so `npm run db:seed` can be re-run.
- Optional seeded FAQ knowledge snippets for the assistant (cancellation policy text, check-in/out, GST invoice note, ID proof requirement, house rules).

**Demo credentials** are printed at the end of the seed run and documented in the README.

---

## 6. Migration & Data Rules

1. `prisma migrate dev` generates SQL; review before applying.
2. Add a second migration file for raw constraints (`btree_gist`, `EXCLUDE`, partial unique).
3. Never delete a listing that has bookings — set `status = ARCHIVED`.
4. Snapshot all money fields on the booking; never recompute historical totals from the listing.
5. If a listing's price changes, existing bookings are untouched.
6. Deleting images removes the DB row and queues storage deletion.
7. The assistant only reads through domain services — **no tables are writable by the LLM**; `assistant_*` rows are written by the server only.

---

## 7. Useful Queries

**Availability for a range** (price params in paise)

```sql
SELECT l.* FROM listings l
WHERE l.status = 'PUBLISHED'
  AND (l.city ILIKE '%' || $1 || '%' OR l.neighborhood ILIKE '%' || $1 || '%' OR l.title ILIKE '%' || $1 || '%')
  AND l.max_guests >= $2
  AND l.base_price_paise BETWEEN $3 AND $4
  AND NOT EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.listing_id = l.id
      AND b.status IN ('PENDING','CONFIRMED')
      AND (b.expires_at IS NULL OR b.expires_at > now())
      AND b.check_in < $6 AND b.check_out > $5
  )
  AND NOT EXISTS (
    SELECT 1 FROM listing_blocks k
    WHERE k.listing_id = l.id
      AND k.start_date < $6 AND k.end_date > $5
  );
```

**Occupancy next 30 days**

```sql
SELECT l.id,
       COALESCE(SUM(LEAST(b.check_out, CURRENT_DATE + 30) - GREATEST(b.check_in, CURRENT_DATE)), 0)::float / 30 AS occupancy
FROM listings l
LEFT JOIN bookings b
  ON b.listing_id = l.id
 AND b.status = 'CONFIRMED'
 AND b.check_in < CURRENT_DATE + 30
 AND b.check_out > CURRENT_DATE
GROUP BY l.id;
```

**Find booking for the assistant** (must also match email — enforced in the tool layer)

```sql
SELECT b.reference, b.status, b.payment_status, b.check_in, b.check_out, b.nights,
       b.total_paise, l.title, l.city, l.cancellation_policy
FROM bookings b JOIN listings l ON l.id = b.listing_id
WHERE b.reference = $1 AND lower(b.guest_email) = lower($2);
```
