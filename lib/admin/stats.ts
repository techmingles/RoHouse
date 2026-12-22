import { prisma } from "@/lib/db";
import type { BookingStatus, PaymentStatus } from "@/lib/generated/prisma/enums";
import {
  ADMIN_RANGES,
  buildMonthlySeries,
  computeOccupancy,
  istDateKey,
  parseAdminRange,
  rangeDays,
  shiftIsoDate,
  summarizeBookings,
  type AdminRange,
  type MonthlyRevenuePoint,
  type OccupancySummary,
} from "@/lib/admin/stats-calc";

/**
 * Dashboard aggregates for `/api/admin/stats` and the admin dashboard page.
 *
 * - Revenue = paid CONFIRMED/COMPLETED bookings created in the selected range.
 * - Occupancy = confirmed/completed nights inside the window / (published
 *   listings x window days), clamped to 100%.
 * - Calendar buckets use IST.
 */

export type UpcomingCheckIn = {
  id: string;
  reference: string;
  guestName: string;
  listingId: string;
  listingTitle: string;
  listingSlug: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  totalPaise: number;
};

export type NeedsAttentionItem = {
  id: string;
  type: "DRAFT" | "NO_PHOTOS" | "PENDING_PAYMENT";
  title: string;
  detail: string;
  href: string;
};

export type AdminStats = {
  range: AdminRange;
  rangeDays: number;
  generatedAt: string;
  kpis: {
    revenuePaise: number;
    confirmedBookings: number;
    avgNightlyPaise: number;
    occupancyPct: number;
    publishedListings: number;
  };
  revenueSeries: MonthlyRevenuePoint[];
  occupancy: OccupancySummary & {
    periodDays: number;
    windowStart: string;
    windowEnd: string;
  };
  upcomingCheckIns: UpcomingCheckIn[];
  needsAttention: NeedsAttentionItem[];
};

/** UTC instant for 00:00 IST (UTC+5:30) on the given calendar date. */
function istDayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000+05:30`);
}

export async function getAdminStats(
  rangeInput: AdminRange | string | null | undefined,
  now: Date = new Date(),
): Promise<AdminStats> {
  const range = parseAdminRange(rangeInput);
  const days = rangeDays(range);
  const todayIso = istDateKey(now);
  const windowStartIso = shiftIsoDate(todayIso, -(days - 1));
  const windowEndIso = shiftIsoDate(todayIso, 1);
  const rangeStart = istDayStart(windowStartIso);
  const rangeEnd = istDayStart(windowEndIso);
  const todayStart = istDayStart(todayIso);

  const seriesTemplate = buildMonthlySeries([], now);
  const firstMonth = seriesTemplate[0]?.month ?? todayIso.slice(0, 7);
  const seriesStart = istDayStart(`${firstMonth}-01`);

  const [
    rangeBookings,
    seriesBookings,
    occupancyBookings,
    publishedListings,
    upcomingRows,
    draftRows,
    noPhotoRows,
    pendingHolds,
  ] = await Promise.all([
    prisma.booking.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
      select: {
        status: true,
        paymentStatus: true,
        totalPaise: true,
        nights: true,
        createdAt: true,
      },
    }),
    prisma.booking.findMany({
      where: {
        createdAt: { gte: seriesStart },
        status: { in: ["CONFIRMED", "COMPLETED"] },
        paymentStatus: "PAID",
      },
      select: {
        status: true,
        paymentStatus: true,
        totalPaise: true,
        createdAt: true,
      },
    }),
    prisma.booking.findMany({
      where: {
        status: { in: ["CONFIRMED", "COMPLETED"] },
        checkIn: { lt: istDayStart(windowEndIso) },
        checkOut: { gt: istDayStart(windowStartIso) },
      },
      select: { status: true, checkIn: true, checkOut: true },
    }),
    prisma.listing.count({ where: { status: "PUBLISHED" } }),
    prisma.booking.findMany({
      where: {
        status: { in: ["CONFIRMED", "PENDING"] },
        checkIn: { gte: todayStart },
      },
      orderBy: [{ checkIn: "asc" }, { createdAt: "asc" }],
      take: 6,
      select: {
        id: true,
        reference: true,
        guestName: true,
        listingId: true,
        checkIn: true,
        checkOut: true,
        nights: true,
        adults: true,
        children: true,
        infants: true,
        status: true,
        paymentStatus: true,
        totalPaise: true,
        listing: { select: { title: true, slug: true } },
      },
    }),
    prisma.listing.findMany({
      where: { status: "DRAFT" },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { id: true, title: true },
    }),
    prisma.listing.findMany({
      where: { status: { not: "ARCHIVED" }, images: { none: {} } },
      orderBy: { updatedAt: "desc" },
      take: 4,
      select: { id: true, title: true },
    }),
    prisma.booking.count({
      where: {
        status: "PENDING",
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
  ]);

  const summary = summarizeBookings(rangeBookings);
  const occupancy = computeOccupancy({
    bookings: occupancyBookings,
    publishedListings,
    windowStartIso,
    windowEndIso,
  });

  const upcomingCheckIns: UpcomingCheckIn[] = upcomingRows.map((row) => ({
    id: row.id,
    reference: row.reference,
    guestName: row.guestName,
    listingId: row.listingId,
    listingTitle: row.listing.title,
    listingSlug: row.listing.slug,
    checkIn: istDateKey(row.checkIn),
    checkOut: istDateKey(row.checkOut),
    nights: row.nights,
    adults: row.adults,
    children: row.children,
    infants: row.infants,
    status: row.status,
    paymentStatus: row.paymentStatus,
    totalPaise: row.totalPaise,
  }));

  const needsAttention: NeedsAttentionItem[] = [];
  if (pendingHolds > 0) {
    needsAttention.push({
      id: "pending-holds",
      type: "PENDING_PAYMENT",
      title: `${pendingHolds} pending payment hold${pendingHolds === 1 ? "" : "s"}`,
      detail: "Awaiting payment confirmation",
      href: "/admin/bookings?status=PENDING",
    });
  }
  const seen = new Set<string>();
  for (const draft of draftRows) {
    seen.add(draft.id);
    needsAttention.push({
      id: `draft:${draft.id}`,
      type: "DRAFT",
      title: draft.title,
      detail: "Draft - finish the listing and publish",
      href: `/admin/listings/${draft.id}/edit`,
    });
  }
  for (const listing of noPhotoRows) {
    if (seen.has(listing.id)) continue;
    seen.add(listing.id);
    needsAttention.push({
      id: `photos:${listing.id}`,
      type: "NO_PHOTOS",
      title: listing.title,
      detail: "No photos uploaded yet",
      href: `/admin/listings/${listing.id}/edit?step=photos`,
    });
  }

  return {
    range,
    rangeDays: days,
    generatedAt: now.toISOString(),
    kpis: {
      revenuePaise: summary.revenuePaise,
      confirmedBookings: summary.confirmedBookings,
      avgNightlyPaise: summary.averageNightlyPaise,
      occupancyPct: occupancy.pct,
      publishedListings,
    },
    revenueSeries: buildMonthlySeries(seriesBookings, now),
    occupancy: {
      ...occupancy,
      periodDays: days,
      windowStart: windowStartIso,
      windowEnd: windowEndIso,
    },
    upcomingCheckIns,
    needsAttention: needsAttention.slice(0, 6),
  };
}

export { ADMIN_RANGES };
