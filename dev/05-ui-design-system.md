# 05 — UI Design System & Page Layouts

## 1. Design Principles

1. **Photos first.** Listings are sold by images; chrome stays quiet.
2. **Price honesty.** Total is visible early; no surprise fees at checkout.
3. **One primary action per screen.** Everything else is secondary or a link.
4. **Calm motion.** 120–200 ms transitions; respect `prefers-reduced-motion`.
5. **Mobile is the default.** Design at 360 px first, then expand.
6. **Never blame the user.** Errors explain and offer a next step.

---

## 2. Design Tokens

### Color

| Token             | Value     | Use                              |
| ----------------- | --------- | -------------------------------- |
| `--bg`            | `#FAF7F2` | page background (warm off-white) |
| `--surface`       | `#FFFFFF` | cards, panels                    |
| `--surface-muted` | `#F3EEE7` | subtle sections, inputs          |
| `--ink`           | `#1C1917` | primary text                     |
| `--ink-muted`     | `#6B6560` | secondary text                   |
| `--border`        | `#E7E1D8` | dividers, card borders           |
| `--primary`       | `#C4553B` | terracotta — Reserve, Publish    |
| `--primary-hover` | `#A9452E` |                                  |
| `--primary-soft`  | `#FBEDE8` | primary-tinted backgrounds       |
| `--success`       | `#3F6B4F` | confirmed, paid                  |
| `--warning`       | `#B7791F` | pending, expiring                |
| `--danger`        | `#B3261E` | destructive, errors              |
| `--info`          | `#2C5F7C` | neutral notices                  |

Contrast: `--ink` on `--bg` = 14.8:1, `--ink-muted` on `--bg` = 5.1:1, white on `--primary` = 4.9:1. All AA.

### Type

| Role    | Font               | Size / line-height  | Weight                                     |
| ------- | ------------------ | ------------------- | ------------------------------------------ |
| Display | Instrument Serif   | 44/1.05 (mobile 34) | 400                                        |
| H1      | Inter              | 36/1.15             | 600                                        |
| H2      | Inter              | 28/1.25             | 600                                        |
| H3      | Inter              | 20/1.35             | 600                                        |
| Body    | Inter              | 16/1.6              | 400                                        |
| Small   | Inter              | 14/1.5              | 400                                        |
| Caption | Inter              | 12/1.4              | 500, tracking 0.02em, uppercase for labels |
| Price   | Inter tabular-nums | 16–22               | 600                                        |

### Space & shape

- Spacing scale: `4, 8, 12, 16, 24, 32, 48, 64, 96`
- Radius: `sm 8`, `md 12`, `lg 16`, `xl 24`, `full 9999`
- Shadow: `card: 0 1px 2px rgba(28,25,23,.06), 0 8px 24px -12px rgba(28,25,23,.12)`
- Border: `1px solid var(--border)`
- Container: `max-w-[1240px] px-4 md:px-6 lg:px-8`

### Breakpoints

`sm 640 · md 768 · lg 1024 · xl 1280`

---

## 3. Component Inventory

### Primitives (shadcn/ui)

`Button` (primary / secondary / ghost / danger / link, sm/md/lg, loading state), `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Switch`, `Slider`, `Popover`, `Dialog`, `Sheet`, `Drawer`, `Tabs`, `Tooltip`, `Badge`, `Skeleton`, `Toast`, `Pagination`, `Breadcrumb`, `Avatar`, `Separator`, `Progress`.

### Domain components

| Component                       | Purpose                    | Notes                                                              |
| ------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| `SearchBar`                     | Home hero + results header | Destination autocomplete, date range, guest stepper, Search button |
| `DateRangePicker`               | Booking + search           | 2 months desktop / 1 mobile, disabled days, min-nights hint        |
| `GuestStepper`                  | Adults/children/infants    | Enforces max guests                                                |
| `ListingCard`                   | Grid + carousel            | 4:3 image, heart, title, meta, price, hover lift                   |
| `ListingGrid`                   | Results                    | Responsive 1/2/3/4 columns                                         |
| `FilterSidebar` / `FilterSheet` | Search                     | Same form component rendered in both                               |
| `PriceSlider`                   | Search                     | Dual-thumb, currency formatted                                     |
| `AmenityPicker`                 | Search + admin             | Chip toggles with icons                                            |
| `ImageGallery`                  | Detail                     | Hero + 4 thumbs, lightbox, swipe, keyboard                         |
| `AmenityGrid`                   | Detail                     | Icon + label, "Show all" dialog                                    |
| `HostCard`                      | Detail                     | Avatar, name, superhost badge, response time                       |
| `AvailabilityCalendar`          | Detail + admin             | Month grid, states, price tooltips                                 |
| `PricePanel`                    | Detail + checkout          | Sticky breakdown, CTA                                              |
| `BookingWidget`                 | Detail                     | Dates + guests + Reserve                                           |
| `BookingSummaryCard`            | Checkout                   | Thumb, dates, guests, edit links                                   |
| `StatusBadge`                   | Admin                      | Maps status → color + label                                        |
| `KpiCard`                       | Admin dashboard            | Label, value, delta, sparkline                                     |
| `DataTable`                     | Admin lists                | Sorting, filters, pagination, row actions, empty state             |
| `BookingDrawer`                 | Admin                      | Detail + actions + timeline                                        |
| `ListingWizard`                 | Admin                      | 8 steps, progress, autosave indicator                              |
| `ImageUploader`                 | Admin                      | Dropzone, reorder, cover select, delete                            |
| `CalendarBoard`                 | Admin calendar             | Rows × days, drag-select, legend                                   |
| `EmptyState`                    | Global                     | Icon, title, body, action                                          |
| `ConfirmDialog`                 | Global                     | Destructive actions, reason field                                  |
| `MobileBottomBar`               | Detail/checkout            | Price + CTA, safe-area padding                                     |

---

## 4. Page Layouts

### 4.1 Home (`/`)

```
┌ Header (transparent over hero) ─ logo · Stays · How it works · Sign in · [List your place] ┐
│ Hero: full-bleed image, overlay gradient                                       │
│   Display headline: "Find your next stay."                                     │
│   Sub: "Verified apartments, transparent pricing, instant availability."       │
│   ┌ SearchBar ───────────────────────────────────────────────┐                 │
│   │ Where        │ Check in–out │ Guests      │ [ Search ]   │                 │
│   └──────────────────────────────────────────────────────────┘                 │
├ Featured stays — heading + "View all" · grid 1/2/3/4 ──────────────────────────┤
├ Browse by destination — 4 city tiles with listing counts ──────────────────────┤
├ Trust strip — 4 icons + one-liners ────────────────────────────────────────────┤
├ How it works — 3 numbered steps ───────────────────────────────────────────────┤
└ Footer — 4 columns + legal + language ─────────────────────────────────────────┘
```

Mobile: search bar stacks into 3 rows inside a rounded card; hero text 34 px; featured grid 1 column (horizontal scroll optional).

### 4.2 Search (`/search`)

```
Header (solid)
┌ Filter chips row (mobile) / Sidebar 280px (desktop) │ Results ─────────────────┐
│ Price slider (₹)                                    │ "37 stays in Goa"        │
│ Amenities                                           │ Sort ▾                   │
│ Property type                                       │ Cards grid               │
│ Bedrooms                                            │ Pagination               │
└─────────────────────────────────────────────────────┴──────────────────────────┘
```

- Sidebar sticky under header, own scroll.
- Mobile: "Filters (2)" pill opens `Sheet`; footer bar "Show 37 stays".
- Card hover: image zoom 1.02, shadow lift.
- Skeleton: 6 cards.

### 4.3 Listing detail (`/listings/[slug]`)

```
Title row + rating · share · save
Gallery: ┌───────────────┬──────┬──────┐
         │   hero        │ img2 │ img3 │
         │               ├──────┼──────┤
         │               │ img4 │ img5 │
         └───────────────┴──────┴──────┘
┌ Main column (8) ──────────────────────────┬ Aside (4) ─────────────┐
│ Host card                                 │ PricePanel (sticky)   │
│ Facts row                                 │  ₹2,500 × 5 nights    │
│ Description                               │  Cleaning ₹1,000      │
│ Amenities (show all)                      │  Service ₹1,500       │
│ AvailabilityCalendar                      │  Total ₹15,000        │
│ Location (map placeholder + neighborhood) │  [ Reserve ]          │
│ Rules · Policy                            │  "You won't be        │
│ Similar listings carousel                 │   charged yet"        │
└───────────────────────────────────────────┴───────────────────────┘
```

- Sticky aside `top: 96px`, own height.
- Mobile: aside becomes fixed bottom bar (price + Reserve); tapping opens a full-screen `Sheet` with calendar + guests + breakdown.
- Gallery mobile: swipeable carousel, "1 / 6" counter.

### 4.4 Checkout (`/book/[listingId]`)

```
Header minimal (logo + "Secure checkout")
┌ Left (7) ─────────────────────────┬ Right (5) sticky ──────────────┐
│ Your trip (summary card)          │ Price breakdown               │
│ Guest details form                │ Total                         │
│ Cancellation policy + checkbox    │ [ Confirm and pay ]           │
│ [ Confirm and pay ] (mobile)      │ Razorpay note (UPI/cards) + lock │
└───────────────────────────────────┴───────────────────────────────┘
```

- 2-step visual: Trip → Payment, though a single page.
- Inline validation on blur; error summary at top on submit.
- On `409`: inline banner "Those dates were just booked" + 3 alternative ranges as buttons.

### 4.5 Confirmation (`/booking/[reference]`)

Centered card: success icon, reference, listing thumb, dates, guests, total, status badge, cancellation policy, "Add to calendar", "Look up another booking".

### 4.6 Admin shell

```
┌ Sidebar 248px ────────┬ Topbar ──────────────────────────────────┐
│ RoHouse               │ Search · Notifications · Avatar menu      │
│ Dashboard             ├──────────────────────────────────────────┤
│ Listings              │ Page content                             │
│ Bookings              │  max-w-[1200px] p-6 lg:p-8               │
│ Calendar              │                                          │
│ Guests                │                                          │
│ Settings              │                                          │
└───────────────────────┴──────────────────────────────────────────┘
```

Mobile: sidebar collapses to a bottom tab bar (Dashboard, Listings, Bookings, Calendar, More) or a hamburger `Sheet`.

### 4.7 Admin dashboard

Row 1: 5 KPI cards (grid 1/2/3/5).
Row 2: revenue bar chart (8 cols) + occupancy donut (4 cols).
Row 3: upcoming check-ins table (7) + "Needs attention" list (5).

### 4.8 Listing wizard

Left: vertical step list with checkmarks. Right: step form card. Footer: Back / Save draft / Continue. Top-right: autosave status ("Saved 2s ago").
Step 5 Photos: drag-drop zone, grid of thumbs with drag handles, star for cover, alt-text input on hover.
Step 8 Review: rendered guest-preview card + validation checklist with green/red rows + Publish.

### 4.9 Admin calendar

Sticky header with month nav + legend + filters. Grid rows = listings, columns = days. Day cells 40 px tall. Bookings render as colored bars spanning their range with guest name (truncated). Drag selection → popover. Hover tooltip with booking reference.

### 4.10 Bookings table

Columns: Reference · Guest · Listing · Check-in → Check-out · Nights · Total · Status · Payment · ⋯
Row click opens drawer. Status badges: PENDING (amber), CONFIRMED (green), COMPLETED (slate), CANCELLED (red outline).

---

## 5. Interaction & Motion

| Element            | Motion                                      |
| ------------------ | ------------------------------------------- |
| Card hover         | translateY(-2px), shadow 150 ms             |
| Button press       | scale 0.98, 100 ms                          |
| Heart save         | scale pop 1 → 1.15 → 1, 200 ms              |
| Price total change | number crossfade 150 ms                     |
| Sheet / Drawer     | slide 220 ms ease-out, backdrop fade 150 ms |
| Skeleton           | shimmer 1.4 s                               |
| Toast              | slide up 180 ms, auto-dismiss 4 s           |

All disabled under `prefers-reduced-motion: reduce`.

---

## 6. Accessibility Requirements

- Landmarks: `header`, `nav`, `main`, `footer`; one `h1` per page; logical heading order.
- Focus: visible `2px` `--primary` ring with `2px` offset; never `outline: none` without replacement.
- Calendar: full keyboard support (arrows = day, PgUp/PgDn = month, Enter = select), `aria-label` per day ("12 June 2026, unavailable, booked").
- Gallery: focus trap in lightbox, arrows + ESC, `aria-live` counter.
- Forms: every input has a `<label>`; errors linked via `aria-describedby`; `aria-invalid`.
- Toasts announced via `role="status"`; errors via `role="alert"`.
- Images have meaningful `alt`; decorative images `alt=""`.
- Color is never the only signal (status badges include text).
- Touch targets ≥ 44×44 px.
- Zoom to 200% without loss of content.

---

## 7. Content & Copy Guidelines

- Buttons: verb-first, sentence case — "Reserve", "Publish listing", "Block dates", "Confirm and pay".
- Headings: sentence case, no exclamation marks.
- Prices: **INR with Indian digit grouping** — `₹2,500`, `₹1,25,000` (`Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })`), never `₹125,000`; no trailing `.00` unless needed in totals/breakdowns.
- Dates: `12–17 Jun 2026` in summaries; `Thu, 12 Jun` in calendars; times in **IST** (`1:00 PM check-in`).
- Phone inputs: `+91` prefix locked, 10-digit mobile, inline validation.
- Microcopy examples use Indian names/contexts (e.g., "Ananya", "Goa", "UPI") in placeholders, never European ones.
- Empty states: state the fact + offer an action ("No stays match these filters. Clear filters").
- Errors: what happened, why, what next ("Those dates were just booked. Here are the nearest available ranges.").

---

## 8. Responsive Rules Summary

| Screen    | Behavior                                                            |
| --------- | ------------------------------------------------------------------- |
| 360–639   | 1-column grids; filter sheet; bottom CTA bar; sidebar → bottom tabs |
| 640–767   | 2-column listing grid; inline filters still sheet                   |
| 768–1023  | 2–3 columns; filter sidebar appears at ≥1024                        |
| 1024–1279 | 3 columns; detail two-column with sticky aside                      |
| ≥1280     | 4 columns; max container 1240 px                                    |

---

## 9. Assets

- **Logo:** wordmark "RoHouse" in Instrument Serif with a small roof glyph; monochrome + terracotta variants.
- **Favicon / OG:** generated from logo; per-listing OG image via `next/og` (title, city, price, cover photo).
- **Illustrations:** only for empty/error states — line style, 2 colors.
- **Photos (seed):** royalty-free Unsplash URLs (Indian properties); replaceable via admin upload.

---

## 10. Booking Assistant UI ("Ask RoHouse")

A local-LLM assistant that answers booking questions from live data. Full behavior in `09-ai-booking-assistant.md`.

**Entry points**

- **Floating trigger:** bottom-right circular button (terracotta, chat icon), 56 px, hidden while a mobile bottom CTA bar is visible on listing/checkout pages (moves above it). Accessible label: "Ask RoHouse — booking help".
- **Inline prompt chips:**
  - Listing detail: "Is it free 12–17 Jun?" · "What's the cancellation policy?" · "Is parking available?"
  - Confirmation page: "When can I check in?" · "How do I cancel?"
  - Lookup page: "What's the status of my booking?"
- **Admin:** not in the guest widget. Admin gets a separate read-only "Support helper" tab in the booking drawer (v1.1) that can query any booking.

**Panel layout**

```
┌ Ask RoHouse ───────────────── ✕ ┐
│  (scrollable message list)        │
│  🤖 "Hi! Ask me about a stay,     │
│      a booking, or policies."     │
│  👤 "Is RH-7F3K9Q confirmed?"     │
│  🤖 "Yes — confirmed for 12–17    │
│      Jun, 2 guests. Total ₹15,000"│
│      [View booking →]             │
│  ┌ chips: What's the policy? ┐   │
├───────────────────────────────────┤
│ Type your question…        [ ➤ ] │
│ Answered by a local AI · Verify   │
│ details on your booking page      │
└───────────────────────────────────┘
```

- Desktop: 380 × 560 px floating card, 16 px radius, same shadow tokens.
- Mobile: full-height sheet from bottom, drag handle, keyboard-safe input (`visualViewport`).
- Streaming text with blinking cursor; tool-use shows a subtle "Checking your booking…" status line, never raw SQL or tool args.
- Assistant messages render a single optional CTA button (`View booking`, `See availability`, `Open listing`) from `links[]`.
- **Identity prompt:** for a booking question without a verified email, assistant asks for the email on the booking; input is sent only for that lookup, not stored in chat text.
- **Errors:** model offline → "Assistant is taking a break. View your booking or email support@rohouse.in." with link.
- Disclaimer under input: "AI answers from RoHouse data. Always confirm on the booking page."
- Reduced motion: no typing animation, text appears directly.

**States:** closed · collapsed launcher · open empty (greeting + 3 suggested chips) · loading (thinking dots + status) · streaming · done · error/offline · rate-limited ("Too many questions — try again in a few minutes").
