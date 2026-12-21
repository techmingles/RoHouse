/**
 * RoHouse availability engine — pure, deterministic, calendar-date math only.
 *
 * A stay is the half-open range [checkIn, checkOut): the check-out day is free
 * for another guest's check-in. All inputs are YYYY-MM-DD calendar dates in
 * IST (or `Date` values at UTC midnight, as Prisma returns for `@db.Date`).
 *
 * The DB call lives in the route handler; this module never touches the DB.
 * Spec: dev/01-product-spec.md §5 (Availability)
 */

import { isValidIsoDate, nightsBetween } from "@/lib/utils";

const DAY_MS = 86_400_000;

/** A half-open range of calendar dates: [checkIn, checkOut). */
export type DateRange = {
  checkIn: string;
  checkOut: string;
};

export type AvailabilityReason =
  | "INVALID_RANGE"
  | "TOO_SOON"
  | "MIN_NIGHTS"
  | "MAX_NIGHTS"
  | "MAX_GUESTS"
  | "BOOKED"
  | "BLOCKED";

export type AvailabilityResult =
  { ok: true; reason?: undefined } | { ok: false; reason: AvailabilityReason };

/** The subset of a listing needed to validate a stay. */
export type AvailabilityListing = {
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  maxGuests: number;
};

export type AvailabilityBooking = {
  checkIn: string | Date;
  checkOut: string | Date;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "COMPLETED" | string;
  /** PENDING holds only block dates until this instant. */
  expiresAt?: string | Date | null;
};

export type AvailabilityBlock = {
  startDate: string | Date;
  endDate: string | Date;
};

export type AvailabilityOptions = {
  /** Clock used for "today in IST" and PENDING expiry checks. Defaults to now. */
  now?: Date;
  /** Paying guests = adults + children (infants excluded). */
  guests?: number;
};

/**
 * Normalize a string or Date into a YYYY-MM-DD calendar date.
 * Prisma returns `@db.Date` columns as UTC-midnight Date objects.
 */
export function toIsoDate(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  if (Number.isNaN(value.getTime())) return "";
  return value.toISOString().slice(0, 10);
}

function utcMsFromIso(isoDate: string): number {
  const [y, m, d] = isoDate.split("-");
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

/** Add (or subtract) calendar days to a YYYY-MM-DD date. Pure UTC math. */
export function addDaysIso(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate) || !Number.isFinite(days)) return "";
  return new Date(utcMsFromIso(isoDate) + Math.trunc(days) * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Today's calendar date in IST (Asia/Kolkata) as YYYY-MM-DD. */
export function todayInIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Half-open interval overlap: existing.start < requested.end && existing.end > requested.start.
 * Adjacent ranges ([10, 14) and [14, 17)) do NOT overlap. Invalid dates → false.
 */
export function overlaps(a: DateRange, b: DateRange): boolean {
  if (
    !isValidIsoDate(a.checkIn) ||
    !isValidIsoDate(a.checkOut) ||
    !isValidIsoDate(b.checkIn) ||
    !isValidIsoDate(b.checkOut)
  ) {
    return false;
  }
  return a.checkIn < b.checkOut && a.checkOut > b.checkIn;
}

/**
 * A booking holds dates when CONFIRMED, or when PENDING and not yet expired.
 * CANCELLED and COMPLETED never hold dates. A PENDING booking without an
 * `expiresAt` is treated as an active hold.
 */
export function isBookingActive(
  booking: AvailabilityBooking,
  now: Date = new Date(),
): boolean {
  if (booking.status === "CONFIRMED") return true;
  if (booking.status !== "PENDING") return false;

  const { expiresAt } = booking;
  if (expiresAt === null || expiresAt === undefined) return true;

  const expiry = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  if (Number.isNaN(expiry.getTime())) return true;
  return expiry.getTime() > now.getTime();
}

/**
 * Validate a stay request against a listing, its bookings and its blocks.
 * Checks run in this order: range → notice → stay length → guests → holds.
 */
export function isAvailable(
  listing: AvailabilityListing,
  bookings: readonly AvailabilityBooking[],
  blocks: readonly AvailabilityBlock[],
  range: DateRange,
  options: AvailabilityOptions = {},
): AvailabilityResult {
  const { checkIn, checkOut } = range;
  const nights = nightsBetween(checkIn, checkOut);
  if (!Number.isFinite(nights) || nights <= 0) {
    return { ok: false, reason: "INVALID_RANGE" };
  }

  const now = options.now ?? new Date();
  const today = todayInIST(now);
  const earliest = addDaysIso(today, Math.max(0, listing.advanceNoticeDays));
  if (checkIn < earliest) {
    return { ok: false, reason: "TOO_SOON" };
  }

  if (nights < listing.minNights) {
    return { ok: false, reason: "MIN_NIGHTS" };
  }
  if (nights > listing.maxNights) {
    return { ok: false, reason: "MAX_NIGHTS" };
  }

  if (options.guests !== undefined) {
    if (!Number.isFinite(options.guests) || options.guests > listing.maxGuests) {
      return { ok: false, reason: "MAX_GUESTS" };
    }
  }

  const requested: DateRange = { checkIn, checkOut };

  for (const booking of bookings) {
    if (!isBookingActive(booking, now)) continue;
    const held: DateRange = {
      checkIn: toIsoDate(booking.checkIn),
      checkOut: toIsoDate(booking.checkOut),
    };
    if (overlaps(requested, held)) {
      return { ok: false, reason: "BOOKED" };
    }
  }

  for (const block of blocks) {
    const held: DateRange = {
      checkIn: toIsoDate(block.startDate),
      checkOut: toIsoDate(block.endDate),
    };
    if (overlaps(requested, held)) {
      return { ok: false, reason: "BLOCKED" };
    }
  }

  return { ok: true };
}

/**
 * Unavailable night → reason map for every night in [from, to).
 * Active (non-expired) PENDING bookings count as BOOKED; a booking wins over
 * a block on the same night. The exclusive end date is never included.
 */
export function getUnavailableDayMap(
  bookings: readonly AvailabilityBooking[],
  blocks: readonly AvailabilityBlock[],
  from: string,
  to: string,
  options: { now?: Date } = {},
): Map<string, "BOOKED" | "BLOCKED"> {
  const result = new Map<string, "BOOKED" | "BLOCKED">();
  if (!isValidIsoDate(from) || !isValidIsoDate(to) || to <= from) return result;

  const now = options.now ?? new Date();
  const window: DateRange = { checkIn: from, checkOut: to };

  const mark = (range: DateRange, reason: "BOOKED" | "BLOCKED") => {
    if (!overlaps(window, range)) return;
    const start = range.checkIn < from ? from : range.checkIn;
    const end = range.checkOut > to ? to : range.checkOut;
    const nights = nightsBetween(start, end);
    for (let i = 0; i < nights; i += 1) {
      const date = addDaysIso(start, i);
      if (reason === "BOOKED" || !result.has(date)) result.set(date, reason);
    }
  };

  for (const booking of bookings) {
    if (!isBookingActive(booking, now)) continue;
    mark(
      { checkIn: toIsoDate(booking.checkIn), checkOut: toIsoDate(booking.checkOut) },
      "BOOKED",
    );
  }
  for (const block of blocks) {
    mark(
      { checkIn: toIsoDate(block.startDate), checkOut: toIsoDate(block.endDate) },
      "BLOCKED",
    );
  }

  return result;
}

/**
 * Sorted list of unavailable nights (YYYY-MM-DD) inside [from, to) caused by
 * active PENDING/CONFIRMED bookings and blocks. Check-out days are excluded.
 */
export function getUnavailableDates(
  bookings: readonly AvailabilityBooking[],
  blocks: readonly AvailabilityBlock[],
  from: string,
  to: string,
  options: { now?: Date } = {},
): string[] {
  return [...getUnavailableDayMap(bookings, blocks, from, to, options).keys()].sort();
}
