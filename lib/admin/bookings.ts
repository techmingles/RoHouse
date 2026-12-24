import type { Prisma } from "@/lib/generated/prisma/client";
import type {
  BookingStatus,
  CancellationPolicy,
  PaymentProvider,
  PaymentStatus,
} from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/db";
import {
  addDaysIso,
  toIsoDate,
  type AvailabilityBlock,
  type AvailabilityBooking,
} from "@/lib/availability";
import { writeAuditLog } from "@/lib/audit";
import {
  computeStayQuote,
  type QuoteFees,
  type QuoteListing,
  type QuoteOverride,
} from "@/lib/booking-quote";
import { policyDetails } from "@/lib/booking-policy";
import type { CancellationPolicyKey } from "@/lib/constants";
import {
  generateBookingReference,
  expireStaleHolds,
  isExclusionViolation,
  isRetryableConflict,
  isUniqueViolation,
} from "@/lib/booking-service";
import { sendBookingCancelledEmail, sendBookingConfirmedEmail } from "@/lib/email";
import { getWorkspaceFees } from "@/lib/admin/settings";
import type { PriceQuote } from "@/lib/booking-types";
import {
  ADMIN_BOOKINGS_PER_PAGE,
  type AdminBookingCancelInput,
  type AdminBookingQuery,
  type AdminBookingUpdateInput,
  type ManualBookingInput,
} from "@/lib/validation/admin-bookings";
import { isUuid } from "@/lib/validation/admin";

/**
 * Admin bookings service (Phase 6).
 *
 * List + detail + timeline, manual booking creation (source MANUAL, immediately
 * CONFIRMED + PAID), confirm / complete / notes / reschedule mutations and
 * cancellation with optional refund. All money is integer paise; stay dates are
 * calendar DATEs. Every mutation writes an audit log row in its transaction.
 */

export type AdminBookingActor = { id: string; ip?: string | null };

const MAX_ATTEMPTS = 4;
const EXPIRED_REASON = "Payment window expired";
const ALTERNATIVE_SEARCH_DAYS = 90;

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─────────────────────────────────────────────────────────────────────────────
// DTOs
// ─────────────────────────────────────────────────────────────────────────────

export type AdminBookingListRow = {
  id: string;
  reference: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string | null;
  listing: { id: string; title: string; city: string; slug: string };
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  totalPaise: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  source: string;
  expiresAt: string | null;
  createdAt: string;
};

export type AdminBookingCounts = {
  all: number;
  pending: number;
  confirmed: number;
  completed: number;
  cancelled: number;
};

export type AdminBookingListingOption = {
  id: string;
  title: string;
  city: string;
};

export type AdminBookingListResult = {
  data: AdminBookingListRow[];
  meta: { total: number; page: number; perPage: number; totalPages: number };
  counts: AdminBookingCounts;
  listings: AdminBookingListingOption[];
};

export type AdminBookingListingInfo = {
  id: string;
  slug: string;
  title: string;
  city: string;
  neighborhood: string | null;
  region: string | null;
  addressLine: string | null;
  postalCode: string | null;
  status: string;
  checkInTime: string;
  checkOutTime: string;
  cancellationPolicy: CancellationPolicy;
  cover: { url: string; alt: string | null } | null;
};

export type AdminBookingDetail = {
  id: string;
  reference: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string | null;
  guestId: string | null;
  listing: AdminBookingListingInfo;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  nightlyTotalPaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  serviceFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  currency: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentProvider: PaymentProvider;
  paymentOrderId: string | null;
  paymentId: string | null;
  source: string;
  notes: string | null;
  expiresAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BookingTimelineEvent = {
  id: string;
  type: "created" | "paid" | "confirmed" | "completed" | "cancelled" | "refunded";
  label: string;
  description: string;
  at: string;
};

export type AdminBookingDetailResult = {
  booking: AdminBookingDetail;
  timeline: BookingTimelineEvent[];
};

// ─────────────────────────────────────────────────────────────────────────────
// Selections & mappers
// ─────────────────────────────────────────────────────────────────────────────

const bookingListSelect = {
  id: true,
  reference: true,
  guestName: true,
  guestEmail: true,
  guestPhone: true,
  checkIn: true,
  checkOut: true,
  nights: true,
  adults: true,
  children: true,
  infants: true,
  totalPaise: true,
  status: true,
  paymentStatus: true,
  source: true,
  expiresAt: true,
  createdAt: true,
  listing: { select: { id: true, title: true, city: true, slug: true } },
} satisfies Prisma.BookingSelect;

type BookingListRowRaw = Prisma.BookingGetPayload<{ select: typeof bookingListSelect }>;

function toListRow(row: BookingListRowRaw): AdminBookingListRow {
  return {
    id: row.id,
    reference: row.reference,
    guestName: row.guestName,
    guestEmail: row.guestEmail,
    guestPhone: row.guestPhone,
    listing: row.listing,
    checkIn: toIsoDate(row.checkIn),
    checkOut: toIsoDate(row.checkOut),
    nights: row.nights,
    adults: row.adults,
    children: row.children,
    infants: row.infants,
    totalPaise: row.totalPaise,
    status: row.status,
    paymentStatus: row.paymentStatus,
    source: row.source,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

const detailListingSelect = {
  id: true,
  slug: true,
  title: true,
  city: true,
  neighborhood: true,
  region: true,
  addressLine: true,
  postalCode: true,
  status: true,
  checkInTime: true,
  checkOutTime: true,
  cancellationPolicy: true,
  images: {
    select: { url: true, alt: true, isCover: true, position: true },
    orderBy: [{ isCover: "desc" }, { position: "asc" }],
    take: 1,
  },
} satisfies Prisma.ListingSelect;

const bookingDetailSelect = {
  id: true,
  reference: true,
  guestName: true,
  guestEmail: true,
  guestPhone: true,
  guestId: true,
  checkIn: true,
  checkOut: true,
  nights: true,
  adults: true,
  children: true,
  infants: true,
  nightlyTotalPaise: true,
  cleaningFeePaise: true,
  extraGuestFeePaise: true,
  serviceFeePaise: true,
  taxPaise: true,
  totalPaise: true,
  currency: true,
  status: true,
  paymentStatus: true,
  paymentProvider: true,
  paymentOrderId: true,
  paymentId: true,
  source: true,
  notes: true,
  expiresAt: true,
  cancelledAt: true,
  cancellationReason: true,
  createdAt: true,
  updatedAt: true,
  listing: { select: detailListingSelect },
} satisfies Prisma.BookingSelect;

type BookingDetailRaw = Prisma.BookingGetPayload<{
  select: typeof bookingDetailSelect;
}>;

function toDetail(row: BookingDetailRaw): AdminBookingDetail {
  const cover = row.listing.images[0];
  return {
    id: row.id,
    reference: row.reference,
    guestName: row.guestName,
    guestEmail: row.guestEmail,
    guestPhone: row.guestPhone,
    guestId: row.guestId,
    listing: {
      id: row.listing.id,
      slug: row.listing.slug,
      title: row.listing.title,
      city: row.listing.city,
      neighborhood: row.listing.neighborhood,
      region: row.listing.region,
      addressLine: row.listing.addressLine,
      postalCode: row.listing.postalCode,
      status: row.listing.status,
      checkInTime: row.listing.checkInTime,
      checkOutTime: row.listing.checkOutTime,
      cancellationPolicy: row.listing.cancellationPolicy,
      cover: cover ? { url: cover.url, alt: cover.alt } : null,
    },
    checkIn: toIsoDate(row.checkIn),
    checkOut: toIsoDate(row.checkOut),
    nights: row.nights,
    adults: row.adults,
    children: row.children,
    infants: row.infants,
    nightlyTotalPaise: row.nightlyTotalPaise,
    cleaningFeePaise: row.cleaningFeePaise,
    extraGuestFeePaise: row.extraGuestFeePaise,
    serviceFeePaise: row.serviceFeePaise,
    taxPaise: row.taxPaise,
    totalPaise: row.totalPaise,
    currency: row.currency,
    status: row.status,
    paymentStatus: row.paymentStatus,
    paymentProvider: row.paymentProvider,
    paymentOrderId: row.paymentOrderId,
    paymentId: row.paymentId,
    source: row.source,
    notes: row.notes,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const TIMELINE_ORDER: Record<BookingTimelineEvent["type"], number> = {
  created: 0,
  paid: 1,
  confirmed: 2,
  completed: 3,
  cancelled: 4,
  refunded: 5,
};

/** Build the guest-facing booking timeline from stored timestamps. */
export function buildBookingTimeline(
  booking: Pick<
    AdminBookingDetail,
    | "id"
    | "createdAt"
    | "updatedAt"
    | "status"
    | "paymentStatus"
    | "paymentProvider"
    | "source"
    | "expiresAt"
    | "cancelledAt"
    | "cancellationReason"
  >,
): BookingTimelineEvent[] {
  const events: BookingTimelineEvent[] = [];
  const created = booking.createdAt;
  const createdLabel =
    booking.source === "MANUAL"
      ? "Manual booking created by the RoHouse team."
      : "Booking request received from the website.";
  events.push({
    id: `${booking.id}:created`,
    type: "created",
    label: "Booking created",
    description: createdLabel,
    at: created,
  });

  const paid =
    booking.paymentStatus === "PAID" ||
    booking.paymentStatus === "REFUNDED" ||
    booking.paymentStatus === "PARTIALLY_REFUNDED";
  if (paid) {
    events.push({
      id: `${booking.id}:paid`,
      type: "paid",
      label: "Payment received",
      description:
        booking.paymentProvider === "MANUAL"
          ? "Recorded as paid (manual booking)."
          : "Payment captured online.",
      at: created,
    });
  }

  if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") {
    events.push({
      id: `${booking.id}:confirmed`,
      type: "confirmed",
      label: "Booking confirmed",
      description:
        booking.paymentStatus === "PAID"
          ? "Dates are locked and the confirmation is with the guest."
          : "Booking confirmed. Payment is still pending.",
      at: created,
    });
  }

  if (booking.status === "CANCELLED") {
    events.push({
      id: `${booking.id}:cancelled`,
      type: "cancelled",
      label: "Booking cancelled",
      description: booking.cancellationReason
        ? `Reason: ${booking.cancellationReason}`
        : "The stay was cancelled and the dates were released.",
      at: booking.cancelledAt ?? booking.updatedAt,
    });
  }

  if (
    booking.paymentStatus === "REFUNDED" ||
    booking.paymentStatus === "PARTIALLY_REFUNDED"
  ) {
    events.push({
      id: `${booking.id}:refunded`,
      type: "refunded",
      label:
        booking.paymentStatus === "REFUNDED"
          ? "Refund processed"
          : "Partial refund processed",
      description:
        booking.paymentStatus === "REFUNDED"
          ? "The full amount was marked for refund."
          : "Part of the total was marked for refund.",
      at: booking.cancelledAt ?? booking.updatedAt,
    });
  }

  if (booking.status === "COMPLETED") {
    events.push({
      id: `${booking.id}:completed`,
      type: "completed",
      label: "Stay completed",
      description: "The guest's stay wrapped up.",
      at: booking.updatedAt,
    });
  }

  if (events.length === 1 && booking.status === "PENDING" && booking.expiresAt) {
    events.push({
      id: `${booking.id}:hold`,
      type: "created",
      label: "Payment pending",
      description: `Dates are held until ${booking.expiresAt}.`,
      at: booking.expiresAt,
    });
  }

  return events.sort((a, b) => {
    const byTime = Date.parse(a.at) - Date.parse(b.at);
    if (byTime !== 0) return byTime;
    return TIMELINE_ORDER[a.type] - TIMELINE_ORDER[b.type];
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// List + detail
// ─────────────────────────────────────────────────────────────────────────────

const SORT_MAP: Record<
  AdminBookingQuery["sort"],
  Prisma.BookingOrderByWithRelationInput[]
> = {
  created_desc: [{ createdAt: "desc" }],
  created_asc: [{ createdAt: "asc" }],
  checkin_asc: [{ checkIn: "asc" }, { createdAt: "desc" }],
  checkin_desc: [{ checkIn: "desc" }, { createdAt: "desc" }],
  total_desc: [{ totalPaise: "desc" }, { createdAt: "desc" }],
  total_asc: [{ totalPaise: "asc" }, { createdAt: "desc" }],
};

function buildBookingWhere(
  query: AdminBookingQuery,
  includeStatus: boolean,
): Prisma.BookingWhereInput {
  const and: Prisma.BookingWhereInput[] = [];
  if (includeStatus && query.status !== "ALL") and.push({ status: query.status });
  if (query.paymentStatus !== "ALL") {
    and.push({ paymentStatus: query.paymentStatus });
  }
  if (query.listingId) and.push({ listingId: query.listingId });
  if (query.from) and.push({ checkOut: { gt: utcDate(query.from) } });
  if (query.to) and.push({ checkIn: { lte: utcDate(query.to) } });
  if (query.q) {
    const q = query.q;
    and.push({
      OR: [
        { reference: { contains: q, mode: "insensitive" } },
        { guestName: { contains: q, mode: "insensitive" } },
        { guestEmail: { contains: q, mode: "insensitive" } },
        { guestPhone: { contains: q, mode: "insensitive" } },
        { listing: { title: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  return and.length > 0 ? { AND: and } : {};
}

export async function listAdminBookings(
  query: AdminBookingQuery,
): Promise<AdminBookingListResult> {
  await expireStaleHolds().catch(() => undefined);
  const where = buildBookingWhere(query, true);
  const countWhere = buildBookingWhere(query, false);

  const [total, statusGroups, listings] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.groupBy({
      by: ["status"],
      where: countWhere,
      _count: { _all: true },
    }),
    prisma.listing.findMany({
      select: { id: true, title: true, city: true },
      orderBy: [{ title: "asc" }],
    }),
  ]);

  const counts: AdminBookingCounts = {
    all: 0,
    pending: 0,
    confirmed: 0,
    completed: 0,
    cancelled: 0,
  };
  for (const group of statusGroups) {
    const count = group._count._all;
    counts.all += count;
    if (group.status === "PENDING") counts.pending = count;
    if (group.status === "CONFIRMED") counts.confirmed = count;
    if (group.status === "COMPLETED") counts.completed = count;
    if (group.status === "CANCELLED") counts.cancelled = count;
  }

  const totalPages = Math.max(1, Math.ceil(total / ADMIN_BOOKINGS_PER_PAGE));
  const page = Math.min(Math.max(1, query.page), totalPages);
  const rows = await prisma.booking.findMany({
    where,
    orderBy: SORT_MAP[query.sort],
    skip: (page - 1) * ADMIN_BOOKINGS_PER_PAGE,
    take: ADMIN_BOOKINGS_PER_PAGE,
    select: bookingListSelect,
  });

  return {
    data: rows.map(toListRow),
    meta: { total, page, perPage: ADMIN_BOOKINGS_PER_PAGE, totalPages },
    counts,
    listings,
  };
}

export async function getAdminBooking(
  id: string,
): Promise<AdminBookingDetailResult | null> {
  if (!isUuid(id)) return null;
  const row = await prisma.booking.findUnique({
    where: { id },
    select: bookingDetailSelect,
  });
  if (!row) return null;
  const booking = toDetail(row);
  return { booking, timeline: buildBookingTimeline(booking) };
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared availability helpers (transactions)
// ─────────────────────────────────────────────────────────────────────────────

type AvailabilityReader = Pick<
  Prisma.TransactionClient,
  "booking" | "listingBlock" | "priceOverride"
>;

type RawListingForQuote = {
  id: string;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  maxGuests: number;
};

const adminListingSelect = {
  id: true,
  slug: true,
  title: true,
  city: true,
  neighborhood: true,
  region: true,
  addressLine: true,
  postalCode: true,
  status: true,
  basePricePaise: true,
  cleaningFeePaise: true,
  extraGuestFeePaise: true,
  includedGuests: true,
  weeklyDiscountPct: true,
  monthlyDiscountPct: true,
  minNights: true,
  maxNights: true,
  advanceNoticeDays: true,
  maxGuests: true,
  checkInTime: true,
  checkOutTime: true,
  cancellationPolicy: true,
} satisfies Prisma.ListingSelect;

function availabilityWindow(input: { checkIn: string; checkOut: string }): {
  windowStart: Date;
  windowEnd: Date;
} {
  const startIso =
    addDaysIso(input.checkIn, -(ALTERNATIVE_SEARCH_DAYS + 2)) || input.checkIn;
  const endIso =
    addDaysIso(input.checkIn, ALTERNATIVE_SEARCH_DAYS + 367) || input.checkOut;
  return { windowStart: utcDate(startIso), windowEnd: utcDate(endIso) };
}

async function loadAvailability(
  client: AvailabilityReader,
  listingId: string,
  input: { checkIn: string; checkOut: string },
  excludeBookingId?: string,
): Promise<{
  bookings: AvailabilityBooking[];
  blocks: AvailabilityBlock[];
  overrides: QuoteOverride[];
}> {
  const { windowStart, windowEnd } = availabilityWindow(input);
  const [bookings, blocks, overrides] = await Promise.all([
    client.booking.findMany({
      where: {
        listingId,
        status: { in: ["PENDING", "CONFIRMED"] },
        ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        checkIn: { lt: windowEnd },
        checkOut: { gt: windowStart },
      },
      select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
    }),
    client.listingBlock.findMany({
      where: {
        listingId,
        startDate: { lt: windowEnd },
        endDate: { gt: windowStart },
      },
      select: { startDate: true, endDate: true },
    }),
    client.priceOverride.findMany({
      where: {
        listingId,
        startDate: { lt: windowEnd },
        endDate: { gt: windowStart },
      },
      orderBy: { createdAt: "asc" },
      select: { startDate: true, endDate: true, nightlyPricePaise: true },
    }),
  ]);
  return {
    bookings: bookings.map((booking) => ({
      checkIn: toIsoDate(booking.checkIn),
      checkOut: toIsoDate(booking.checkOut),
      status: booking.status,
      expiresAt: booking.expiresAt,
    })),
    blocks: blocks.map((block) => ({
      startDate: toIsoDate(block.startDate),
      endDate: toIsoDate(block.endDate),
    })),
    overrides: overrides.map((override) => ({
      startDate: toIsoDate(override.startDate),
      endDate: toIsoDate(override.endDate),
      nightlyPricePaise: override.nightlyPricePaise,
    })),
  };
}

function quoteListingFromRow(row: RawListingForQuote): QuoteListing {
  return {
    id: row.id,
    basePricePaise: row.basePricePaise,
    cleaningFeePaise: row.cleaningFeePaise,
    extraGuestFeePaise: row.extraGuestFeePaise,
    includedGuests: row.includedGuests,
    weeklyDiscountPct: row.weeklyDiscountPct,
    monthlyDiscountPct: row.monthlyDiscountPct,
    minNights: row.minNights,
    maxNights: row.maxNights,
    advanceNoticeDays: row.advanceNoticeDays,
    maxGuests: row.maxGuests,
  };
}

function listingArea(listing: { neighborhood: string | null; city: string }): string {
  return [listing.neighborhood, listing.city].filter(Boolean).join(", ");
}

function listingFullAddress(listing: {
  addressLine: string | null;
  neighborhood: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
}): string | null {
  const parts = [
    listing.addressLine,
    listing.neighborhood,
    listing.city,
    listing.region,
    listing.postalCode,
  ].filter((part): part is string => Boolean(part && part.trim()));
  return parts.length > 0 ? parts.join(", ") : null;
}

type EmailRow = {
  reference: string;
  guestName: string;
  guestEmail: string;
  checkIn: Date;
  checkOut: Date;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  totalPaise: number;
  listing: {
    title: string;
    city: string;
    neighborhood: string | null;
    region: string | null;
    addressLine: string | null;
    postalCode: string | null;
    checkInTime: string;
    checkOutTime: string;
    cancellationPolicy: CancellationPolicy;
  };
};

export function bookingEmailPayload(booking: EmailRow) {
  const { listing } = booking;
  const policy = policyDetails(listing.cancellationPolicy as CancellationPolicyKey);
  return {
    reference: booking.reference,
    guestName: booking.guestName,
    guestEmail: booking.guestEmail,
    listingTitle: listing.title,
    checkIn: toIsoDate(booking.checkIn),
    checkOut: toIsoDate(booking.checkOut),
    nights: booking.nights,
    adults: booking.adults,
    children: booking.children,
    infants: booking.infants,
    totalPaise: booking.totalPaise,
    area: listingArea(listing),
    address: listingFullAddress(listing),
    checkInTime: listing.checkInTime,
    checkOutTime: listing.checkOutTime,
    policyLabel: policy.label,
    policySummary: policy.summary,
  };
}

const emailSelect = {
  reference: true,
  guestName: true,
  guestEmail: true,
  checkIn: true,
  checkOut: true,
  nights: true,
  adults: true,
  children: true,
  infants: true,
  totalPaise: true,
  listing: {
    select: {
      title: true,
      city: true,
      neighborhood: true,
      region: true,
      addressLine: true,
      postalCode: true,
      checkInTime: true,
      checkOutTime: true,
      cancellationPolicy: true,
    },
  },
} satisfies Prisma.BookingSelect;

async function sendConfirmedEmail(bookingId: string): Promise<void> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: emailSelect,
  });
  if (!booking) return;
  await sendBookingConfirmedEmail(bookingEmailPayload(booking)).catch(() => undefined);
}

async function sendCancelledEmail(
  bookingId: string,
  options: { reason: string; refundEligible: boolean },
): Promise<void> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: emailSelect,
  });
  if (!booking) return;
  const payload = bookingEmailPayload(booking);
  await sendBookingCancelledEmail({
    reference: payload.reference,
    guestName: payload.guestName,
    guestEmail: payload.guestEmail,
    listingTitle: payload.listingTitle,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    nights: payload.nights,
    adults: payload.adults,
    children: payload.children,
    infants: payload.infants,
    totalPaise: payload.totalPaise,
    refundEligible: options.refundEligible,
    refundPct: options.refundEligible ? 100 : 0,
    reason: options.reason,
  }).catch(() => undefined);
}

// ─────────────────────────────────────────────────────────────────────────────
// Manual booking creation: POST /api/admin/bookings
// ─────────────────────────────────────────────────────────────────────────────

export type CreateManualBookingResult =
  | {
      ok: true;
      booking: {
        id: string;
        reference: string;
        status: "CONFIRMED";
        paymentStatus: "PAID";
        source: "MANUAL";
        totalPaise: number;
        nights: number;
      };
    }
  | { ok: false; kind: "NOT_FOUND"; message: string }
  | {
      ok: false;
      kind: "UNAVAILABLE";
      code: "DATE_UNAVAILABLE" | "MIN_NIGHTS" | "MAX_GUESTS";
      status: 409 | 422;
      message: string;
      details: { reason: string; alternatives?: unknown[] };
    }
  | { ok: false; kind: "CONFLICT"; message: string };

type ManualTxOutcome =
  | {
      kind: "CREATED";
      id: string;
      reference: string;
      quote: PriceQuote;
    }
  | { kind: "NOT_FOUND" }
  | {
      kind: "UNAVAILABLE";
      code: "DATE_UNAVAILABLE" | "MIN_NIGHTS" | "MAX_GUESTS";
      status: 409 | 422;
      message: string;
      details: { reason: string; alternatives?: unknown[] };
    };

export async function createManualBooking(
  input: ManualBookingInput,
  actor: AdminBookingActor,
  options: { now?: Date } = {},
): Promise<CreateManualBookingResult> {
  const now = options.now ?? new Date();
  const fees: QuoteFees = await getWorkspaceFees();
  const guestEmail = input.guest.email.toLowerCase();

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const reference = generateBookingReference();
    try {
      const outcome = await prisma.$transaction(
        async (tx): Promise<ManualTxOutcome> => {
          // Serialize with public/other admin booking attempts and blocks.
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM listings WHERE id = ${input.listingId}::uuid FOR UPDATE
          `;
          if (locked.length === 0) return { kind: "NOT_FOUND" };

          const listing = await tx.listing.findFirst({
            where: { id: input.listingId, status: { not: "ARCHIVED" } },
            select: adminListingSelect,
          });
          if (!listing) return { kind: "NOT_FOUND" };

          await tx.booking.updateMany({
            where: {
              listingId: listing.id,
              status: "PENDING",
              paymentStatus: { not: "PAID" },
              expiresAt: { lt: now },
            },
            data: {
              status: "CANCELLED",
              cancelledAt: now,
              cancellationReason: EXPIRED_REASON,
            },
          });

          const availability = await loadAvailability(tx, listing.id, input);
          const stay = computeStayQuote({
            listing: quoteListingFromRow(listing),
            overrides: availability.overrides,
            bookings: availability.bookings,
            blocks: availability.blocks,
            input: {
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              adults: input.adults,
              children: input.children,
              infants: input.infants,
            },
            now,
            fees,
          });
          if (!stay.ok) {
            return {
              kind: "UNAVAILABLE",
              code:
                stay.code === "MIN_NIGHTS" || stay.code === "MAX_GUESTS"
                  ? stay.code
                  : "DATE_UNAVAILABLE",
              status: stay.status,
              message: stay.message,
              details: {
                reason: stay.reason,
                ...(stay.alternatives.length > 0
                  ? { alternatives: stay.alternatives }
                  : {}),
              },
            };
          }

          const quote = stay.quote;
          const existingGuest = await tx.user.findUnique({
            where: { email: guestEmail },
            select: { id: true },
          });
          const booking = await tx.booking.create({
            data: {
              reference,
              listingId: listing.id,
              guestId: existingGuest?.id ?? null,
              guestName: input.guest.name,
              guestEmail,
              guestPhone: input.guest.phone,
              checkIn: utcDate(input.checkIn),
              checkOut: utcDate(input.checkOut),
              nights: quote.nights,
              adults: input.adults,
              children: input.children,
              infants: input.infants,
              nightlyTotalPaise: quote.nightlyTotalPaise,
              cleaningFeePaise: quote.cleaningFeePaise,
              extraGuestFeePaise: quote.extraGuestFeePaise,
              serviceFeePaise: quote.serviceFeePaise,
              taxPaise: quote.taxPaise,
              totalPaise: quote.totalPaise,
              currency: "INR",
              status: "CONFIRMED",
              paymentStatus: "PAID",
              paymentProvider: "MANUAL",
              notes: input.notes ?? null,
              source: "MANUAL",
              expiresAt: null,
              createdAt: now,
            },
            select: { id: true, reference: true },
          });

          await writeAuditLog(
            {
              actorId: actor.id,
              action: "booking.created",
              entity: "booking",
              entityId: booking.id,
              metadata: {
                reference: booking.reference,
                listingId: listing.id,
                source: "MANUAL",
                guestEmail,
                checkIn: input.checkIn,
                checkOut: input.checkOut,
                nights: quote.nights,
                totalPaise: quote.totalPaise,
              },
              ip: actor.ip ?? null,
            },
            tx,
          );

          return {
            kind: "CREATED",
            id: booking.id,
            reference: booking.reference,
            quote,
          };
        },
        { isolationLevel: "Serializable", timeout: 15_000, maxWait: 10_000 },
      );

      if (outcome.kind === "NOT_FOUND") {
        return {
          ok: false,
          kind: "NOT_FOUND",
          message: "We couldn't find that stay.",
        };
      }
      if (outcome.kind === "UNAVAILABLE") {
        return {
          ok: false,
          kind: "UNAVAILABLE",
          code: outcome.code,
          status: outcome.status,
          message: outcome.message,
          details: outcome.details,
        };
      }

      await sendConfirmedEmail(outcome.id);
      return {
        ok: true,
        booking: {
          id: outcome.id,
          reference: outcome.reference,
          status: "CONFIRMED",
          paymentStatus: "PAID",
          source: "MANUAL",
          totalPaise: outcome.quote.totalPaise,
          nights: outcome.quote.nights,
        },
      };
    } catch (error) {
      if (
        isRetryableConflict(error) ||
        isUniqueViolation(error) ||
        isExclusionViolation(error)
      ) {
        await sleep(15 + attempt * 20);
        continue;
      }
      throw error;
    }
  }

  return {
    ok: false,
    kind: "CONFLICT",
    message: "We couldn't reserve those dates just now. Please try again.",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Update booking: PATCH /api/admin/bookings/:id
// ─────────────────────────────────────────────────────────────────────────────

export type UpdateAdminBookingResult =
  | { ok: true; detail: AdminBookingDetailResult }
  | { ok: false; kind: "NOT_FOUND" }
  | { ok: false; kind: "CONFLICT"; message: string }
  | {
      ok: false;
      kind: "UNAVAILABLE";
      code: "DATE_UNAVAILABLE" | "MIN_NIGHTS" | "MAX_GUESTS";
      status: 409 | 422;
      message: string;
      details: { reason: string; alternatives?: unknown[] };
    };

type UpdateTxOutcome =
  | { kind: "OK"; id: string; sendConfirmedEmail: boolean }
  | { kind: "NOT_FOUND" }
  | { kind: "CONFLICT"; message: string }
  | {
      kind: "UNAVAILABLE";
      code: "DATE_UNAVAILABLE" | "MIN_NIGHTS" | "MAX_GUESTS";
      status: 409 | 422;
      message: string;
      details: { reason: string; alternatives?: unknown[] };
    };

export async function updateAdminBooking(
  id: string,
  input: AdminBookingUpdateInput,
  actor: AdminBookingActor,
  options: { now?: Date } = {},
): Promise<UpdateAdminBookingResult> {
  if (!isUuid(id)) return { ok: false, kind: "NOT_FOUND" };
  const now = options.now ?? new Date();
  const fees: QuoteFees = await getWorkspaceFees();

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const outcome = await prisma.$transaction(
        async (tx): Promise<UpdateTxOutcome> => {
          const initial = await tx.booking.findUnique({
            where: { id },
            select: { listingId: true },
          });
          if (!initial) return { kind: "NOT_FOUND" };

          // Serialize with booking creation / blocks / other edits.
          await tx.$queryRaw`
            SELECT id FROM listings WHERE id = ${initial.listingId}::uuid FOR UPDATE
          `;
          await tx.$queryRaw`
            SELECT id FROM bookings WHERE id = ${id}::uuid FOR UPDATE
          `;

          const booking = await tx.booking.findUnique({
            where: { id },
            select: {
              id: true,
              reference: true,
              listingId: true,
              status: true,
              paymentStatus: true,
              notes: true,
              checkIn: true,
              checkOut: true,
              nights: true,
              adults: true,
              children: true,
              infants: true,
              totalPaise: true,
            },
          });
          if (!booking) return { kind: "NOT_FOUND" };

          const listing = await tx.listing.findUnique({
            where: { id: booking.listingId },
            select: adminListingSelect,
          });
          if (!listing) return { kind: "NOT_FOUND" };

          const data: Prisma.BookingUpdateInput = {};
          const audits: Array<{ action: string; metadata: Record<string, unknown> }> =
            [];
          let sendConfirm = false;

          if (input.notes !== undefined) {
            data.notes = input.notes;
            audits.push({
              action: "booking.notes_updated",
              metadata: {
                reference: booking.reference,
                previousNotes: booking.notes,
                notes: input.notes,
              },
            });
          }

          if (input.status === "CONFIRMED") {
            if (booking.status !== "PENDING") {
              return {
                kind: "CONFLICT",
                message:
                  booking.status === "CONFIRMED"
                    ? "This booking is already confirmed."
                    : "Only pending bookings can be confirmed.",
              };
            }
            data.status = "CONFIRMED";
            // Clearing the hold keeps the booking active even if unpaid.
            data.expiresAt = null;
            sendConfirm = true;
            audits.push({
              action: "booking.confirmed",
              metadata: {
                reference: booking.reference,
                previousStatus: booking.status,
                paymentStatus: booking.paymentStatus,
              },
            });
          } else if (input.status === "COMPLETED") {
            if (booking.status !== "CONFIRMED") {
              return {
                kind: "CONFLICT",
                message: "Only confirmed bookings can be marked completed.",
              };
            }
            data.status = "COMPLETED";
            audits.push({
              action: "booking.completed",
              metadata: {
                reference: booking.reference,
                previousStatus: booking.status,
              },
            });
          }

          if (input.checkIn !== undefined && input.checkOut !== undefined) {
            if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
              return {
                kind: "CONFLICT",
                message: "Only pending or confirmed bookings can be rescheduled.",
              };
            }
            const previousCheckIn = toIsoDate(booking.checkIn);
            const previousCheckOut = toIsoDate(booking.checkOut);
            const datesChanged =
              previousCheckIn !== input.checkIn || previousCheckOut !== input.checkOut;

            if (datesChanged) {
              await tx.booking.updateMany({
                where: {
                  listingId: booking.listingId,
                  status: "PENDING",
                  paymentStatus: { not: "PAID" },
                  expiresAt: { lt: now },
                },
                data: {
                  status: "CANCELLED",
                  cancelledAt: now,
                  cancellationReason: EXPIRED_REASON,
                },
              });

              const availability = await loadAvailability(
                tx,
                booking.listingId,
                { checkIn: input.checkIn, checkOut: input.checkOut },
                booking.id,
              );
              const stay = computeStayQuote({
                listing: quoteListingFromRow(listing),
                overrides: availability.overrides,
                bookings: availability.bookings,
                blocks: availability.blocks,
                input: {
                  checkIn: input.checkIn,
                  checkOut: input.checkOut,
                  adults: booking.adults,
                  children: booking.children,
                  infants: booking.infants,
                },
                now,
                fees,
              });
              if (!stay.ok) {
                return {
                  kind: "UNAVAILABLE",
                  code:
                    stay.code === "MIN_NIGHTS" || stay.code === "MAX_GUESTS"
                      ? stay.code
                      : "DATE_UNAVAILABLE",
                  status: stay.status,
                  message: stay.message,
                  details: {
                    reason: stay.reason,
                    ...(stay.alternatives.length > 0
                      ? { alternatives: stay.alternatives }
                      : {}),
                  },
                };
              }
              const quote = stay.quote;
              data.checkIn = utcDate(input.checkIn);
              data.checkOut = utcDate(input.checkOut);
              data.nights = quote.nights;
              data.nightlyTotalPaise = quote.nightlyTotalPaise;
              data.cleaningFeePaise = quote.cleaningFeePaise;
              data.extraGuestFeePaise = quote.extraGuestFeePaise;
              data.serviceFeePaise = quote.serviceFeePaise;
              data.taxPaise = quote.taxPaise;
              data.totalPaise = quote.totalPaise;
              audits.push({
                action: "booking.dates_changed",
                metadata: {
                  reference: booking.reference,
                  previous: {
                    checkIn: previousCheckIn,
                    checkOut: previousCheckOut,
                    nights: booking.nights,
                    totalPaise: booking.totalPaise,
                  },
                  next: {
                    checkIn: input.checkIn,
                    checkOut: input.checkOut,
                    nights: quote.nights,
                    totalPaise: quote.totalPaise,
                  },
                },
              });
            }
          }

          if (Object.keys(data).length > 0) {
            await tx.booking.update({ where: { id }, data });
            for (const audit of audits) {
              await writeAuditLog(
                {
                  actorId: actor.id,
                  action: audit.action,
                  entity: "booking",
                  entityId: id,
                  metadata: audit.metadata,
                  ip: actor.ip ?? null,
                },
                tx,
              );
            }
          }

          return { kind: "OK", id, sendConfirmedEmail: sendConfirm };
        },
        { isolationLevel: "Serializable", timeout: 15_000, maxWait: 10_000 },
      );

      if (outcome.kind === "NOT_FOUND") return { ok: false, kind: "NOT_FOUND" };
      if (outcome.kind === "CONFLICT") {
        return { ok: false, kind: "CONFLICT", message: outcome.message };
      }
      if (outcome.kind === "UNAVAILABLE") {
        return {
          ok: false,
          kind: "UNAVAILABLE",
          code: outcome.code,
          status: outcome.status,
          message: outcome.message,
          details: outcome.details,
        };
      }

      if (outcome.sendConfirmedEmail) {
        await sendConfirmedEmail(outcome.id);
      }
      const detail = await getAdminBooking(outcome.id);
      if (!detail) return { ok: false, kind: "NOT_FOUND" };
      return { ok: true, detail };
    } catch (error) {
      if (
        isRetryableConflict(error) ||
        isExclusionViolation(error) ||
        isUniqueViolation(error)
      ) {
        await sleep(15 + attempt * 20);
        continue;
      }
      throw error;
    }
  }

  return {
    ok: false,
    kind: "CONFLICT",
    message: "This booking changed while we updated it. Please refresh and try again.",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cancel booking: POST /api/admin/bookings/:id/cancel
// ─────────────────────────────────────────────────────────────────────────────

export type CancelAdminBookingResult =
  | { ok: true; detail: AdminBookingDetailResult; refunded: boolean }
  | { ok: false; kind: "NOT_FOUND" }
  | { ok: false; kind: "CONFLICT"; message: string };

type CancelTxOutcome =
  | {
      kind: "OK";
      id: string;
      reason: string;
      refunded: boolean;
    }
  | { kind: "NOT_FOUND" }
  | { kind: "CONFLICT"; message: string };

export async function cancelAdminBooking(
  id: string,
  input: AdminBookingCancelInput,
  actor: AdminBookingActor,
  options: { now?: Date } = {},
): Promise<CancelAdminBookingResult> {
  if (!isUuid(id)) return { ok: false, kind: "NOT_FOUND" };
  const now = options.now ?? new Date();

  const outcome = await prisma.$transaction(
    async (tx): Promise<CancelTxOutcome> => {
      const initial = await tx.booking.findUnique({
        where: { id },
        select: { listingId: true },
      });
      if (!initial) return { kind: "NOT_FOUND" };

      await tx.$queryRaw`
        SELECT id FROM listings WHERE id = ${initial.listingId}::uuid FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM bookings WHERE id = ${id}::uuid FOR UPDATE
      `;

      const booking = await tx.booking.findUnique({
        where: { id },
        select: {
          id: true,
          reference: true,
          status: true,
          paymentStatus: true,
        },
      });
      if (!booking) return { kind: "NOT_FOUND" };

      if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
        return {
          kind: "CONFLICT",
          message:
            booking.status === "CANCELLED"
              ? "This booking is already cancelled."
              : "Only pending or confirmed bookings can be cancelled.",
        };
      }

      const refunded = input.refund && booking.paymentStatus === "PAID";
      const nextPaymentStatus: PaymentStatus = refunded
        ? "REFUNDED"
        : booking.paymentStatus;

      await tx.booking.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancellationReason: input.reason,
          paymentStatus: nextPaymentStatus,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.id,
          action: "booking.cancelled",
          entity: "booking",
          entityId: id,
          metadata: {
            reference: booking.reference,
            previousStatus: booking.status,
            previousPaymentStatus: booking.paymentStatus,
            paymentStatus: nextPaymentStatus,
            reason: input.reason,
            refundRequested: input.refund,
            refunded,
          },
          ip: actor.ip ?? null,
        },
        tx,
      );

      return {
        kind: "OK",
        id,
        reason: input.reason,
        refunded,
      };
    },
    { isolationLevel: "Serializable", timeout: 15_000, maxWait: 10_000 },
  );

  if (outcome.kind === "NOT_FOUND") return { ok: false, kind: "NOT_FOUND" };
  if (outcome.kind === "CONFLICT") {
    return { ok: false, kind: "CONFLICT", message: outcome.message };
  }

  await sendCancelledEmail(outcome.id, {
    reason: outcome.reason,
    refundEligible: outcome.refunded,
  });
  const detail = await getAdminBooking(outcome.id);
  if (!detail) return { ok: false, kind: "NOT_FOUND" };
  return { ok: true, detail, refunded: outcome.refunded };
}
