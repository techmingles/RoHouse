import { prisma } from "@/lib/db";
import { apiError, jsonOk } from "@/lib/api";
import {
  addDaysIso,
  getUnavailableDayMap,
  toIsoDate,
  todayInIST,
  type AvailabilityBlock,
  type AvailabilityBooking,
} from "@/lib/availability";
import { isValidIsoDate, nightsBetween } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_RANGE_DAYS = 370;
const DEFAULT_RANGE_DAYS = 60;

type CalendarDay =
  | { date: string; available: true; pricePaise: number; override?: true }
  | {
      date: string;
      available: false;
      reason: "BOOKED" | "BLOCKED" | "PAST" | "ADVANCE_NOTICE";
    };

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/**
 * GET /api/listings/:id/availability?from=&to=
 * Day-level calendar state. Never cached. Accepts listing id (UUID) or slug.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const url = new URL(request.url);
  const now = new Date();
  const today = todayInIST(now);

  const from = url.searchParams.get("from")?.trim() || today;
  const to =
    url.searchParams.get("to")?.trim() || addDaysIso(from, DEFAULT_RANGE_DAYS - 1);

  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fields: [
        ...(!isValidIsoDate(from)
          ? [{ path: "from", message: "Use a valid date in YYYY-MM-DD format." }]
          : []),
        ...(!isValidIsoDate(to)
          ? [{ path: "to", message: "Use a valid date in YYYY-MM-DD format." }]
          : []),
      ],
    });
  }

  const rangeNights = nightsBetween(from, to);
  if (!Number.isFinite(rangeNights) || rangeNights <= 0) {
    return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fields: [{ path: "to", message: "`to` must be after `from`." }],
    });
  }
  if (rangeNights > MAX_RANGE_DAYS) {
    return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fields: [{ path: "to", message: `Range cannot exceed ${MAX_RANGE_DAYS} days.` }],
    });
  }

  const lookup = UUID_RE.test(slug) ? { id: slug } : { slug };
  const listing = await prisma.listing.findFirst({
    where: { status: "PUBLISHED", ...lookup },
    select: {
      id: true,
      basePricePaise: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      bookings: {
        where: {
          status: { in: ["PENDING", "CONFIRMED"] },
          checkIn: { lt: utcDate(to) },
          checkOut: { gt: utcDate(from) },
        },
        select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
      },
      blocks: {
        where: { startDate: { lt: utcDate(to) }, endDate: { gt: utcDate(from) } },
        select: { startDate: true, endDate: true },
      },
      overrides: {
        where: { startDate: { lt: utcDate(to) }, endDate: { gt: utcDate(from) } },
        select: { startDate: true, endDate: true, nightlyPricePaise: true },
      },
    },
  });

  if (!listing) {
    return apiError(404, "NOT_FOUND", "We couldn't find that stay.");
  }

  const bookings: AvailabilityBooking[] = listing.bookings.map((booking) => ({
    checkIn: toIsoDate(booking.checkIn),
    checkOut: toIsoDate(booking.checkOut),
    status: booking.status,
    expiresAt: booking.expiresAt,
  }));
  const blocks: AvailabilityBlock[] = listing.blocks.map((block) => ({
    startDate: toIsoDate(block.startDate),
    endDate: toIsoDate(block.endDate),
  }));
  const unavailable = getUnavailableDayMap(bookings, blocks, from, to, { now });
  const earliest = addDaysIso(today, Math.max(0, listing.advanceNoticeDays));
  const overrides = listing.overrides.map((override) => ({
    start: toIsoDate(override.startDate),
    end: toIsoDate(override.endDate),
    pricePaise: override.nightlyPricePaise,
  }));

  const days: CalendarDay[] = [];
  for (let index = 0; index < rangeNights; index += 1) {
    const date = addDaysIso(from, index);
    const held = unavailable.get(date);

    if (date < today) {
      days.push({ date, available: false, reason: "PAST" });
      continue;
    }
    if (held) {
      days.push({ date, available: false, reason: held });
      continue;
    }
    if (date < earliest) {
      days.push({ date, available: false, reason: "ADVANCE_NOTICE" });
      continue;
    }

    let pricePaise = listing.basePricePaise;
    let hasOverride = false;
    for (const override of overrides) {
      if (date >= override.start && date < override.end) {
        pricePaise = override.pricePaise;
        hasOverride = true;
      }
    }
    days.push(
      hasOverride
        ? { date, available: true, pricePaise, override: true }
        : { date, available: true, pricePaise },
    );
  }

  return jsonOk(
    {
      listingId: listing.id,
      from,
      to,
      minNights: listing.minNights,
      maxNights: listing.maxNights,
      advanceNoticeDays: listing.advanceNoticeDays,
      days,
    },
    { cache: "no-store" },
  );
}
