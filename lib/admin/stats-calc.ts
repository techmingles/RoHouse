import { nightsBetween } from "@/lib/utils";

/**
 * Pure dashboard math for `/api/admin/stats` and the admin dashboard page.
 * All calendar months/days are bucketed in IST (UTC+5:30, no DST).
 */

export const ADMIN_RANGES = ["7d", "30d", "90d", "12m"] as const;
export type AdminRange = (typeof ADMIN_RANGES)[number];

const RANGE_DAYS: Record<AdminRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "12m": 365,
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function parseAdminRange(value: string | null | undefined): AdminRange {
  return (ADMIN_RANGES as readonly string[]).includes(value ?? "")
    ? (value as AdminRange)
    : "30d";
}

export function rangeDays(range: AdminRange): number {
  return RANGE_DAYS[range];
}

/** `YYYY-MM-DD` for a timestamp in IST. */
export function istDateKey(value: Date): string {
  return new Date(value.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** `YYYY-MM` for a timestamp in IST. */
export function istMonthKey(value: Date): string {
  return istDateKey(value).slice(0, 7);
}

/** Shift a `YYYY-MM-DD` calendar date by whole days (UTC date math). */
export function shiftIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return date.toISOString().slice(0, 10);
}

export type StatsBookingRecord = {
  status: string;
  paymentStatus: string;
  totalPaise: number;
  nights: number;
  createdAt: Date;
  checkIn: Date;
  checkOut: Date;
};

export type MonthlyRevenuePoint = {
  month: string;
  label: string;
  period: string;
  revenuePaise: number;
  bookings: number;
};

const COUNTED_STATUSES = new Set(["CONFIRMED", "COMPLETED"]);

/**
 * Revenue is recognised for paid, confirmed/completed bookings (status
 * CONFIRMED or COMPLETED and paymentStatus PAID). Refunded/failed payments are
 * excluded; partial refunds are not tracked at row level in v1.
 */
export function isPaidBooking(booking: {
  status: string;
  paymentStatus: string;
}): boolean {
  return COUNTED_STATUSES.has(booking.status) && booking.paymentStatus === "PAID";
}

export function isConfirmedBooking(booking: { status: string }): boolean {
  return COUNTED_STATUSES.has(booking.status);
}

/** 12 monthly buckets ending with the current IST month. */
export function buildMonthlySeries(
  bookings: ReadonlyArray<
    Pick<StatsBookingRecord, "status" | "paymentStatus" | "totalPaise" | "createdAt">
  >,
  now: Date,
): MonthlyRevenuePoint[] {
  const currentMonthKey = istMonthKey(now);
  const [yearStr, monthStr] = currentMonthKey.split("-");
  const currentYear = Number(yearStr ?? "1970");
  const currentMonth = Number(monthStr ?? "01");

  const buckets = new Map<string, MonthlyRevenuePoint>();
  const series: MonthlyRevenuePoint[] = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(currentYear, currentMonth - 1 - offset, 1));
    const month = date.toISOString().slice(0, 7);
    const label = MONTH_LABELS[date.getUTCMonth()] ?? "";
    const point: MonthlyRevenuePoint = {
      month,
      label,
      period: `${label} ${date.getUTCFullYear()}`,
      revenuePaise: 0,
      bookings: 0,
    };
    buckets.set(month, point);
    series.push(point);
  }

  for (const booking of bookings) {
    if (!isPaidBooking(booking)) continue;
    const key = istMonthKey(booking.createdAt);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.revenuePaise += booking.totalPaise;
    bucket.bookings += 1;
  }
  return series;
}

export type OccupancySummary = {
  occupiedNights: number;
  availableNights: number;
  pct: number;
};

/**
 * Occupancy for the window `[windowStartIso, windowEndIso)` (whole IST days):
 * confirmed/completed nights that fall inside the window divided by
 * (published listings × days). Clamped to 100%.
 */
export function computeOccupancy(input: {
  bookings: ReadonlyArray<{
    status: string;
    checkIn: Date;
    checkOut: Date;
  }>;
  publishedListings: number;
  windowStartIso: string;
  windowEndIso: string;
}): OccupancySummary {
  const days = Math.max(
    0,
    nightsBetween(input.windowStartIso, input.windowEndIso) || 0,
  );
  const availableNights = days * Math.max(0, input.publishedListings);
  if (availableNights === 0) {
    return { occupiedNights: 0, availableNights: 0, pct: 0 };
  }

  let occupiedNights = 0;
  for (const booking of input.bookings) {
    if (!isConfirmedBooking(booking)) continue;
    const checkIn = booking.checkIn.toISOString().slice(0, 10);
    const checkOut = booking.checkOut.toISOString().slice(0, 10);
    const start = checkIn > input.windowStartIso ? checkIn : input.windowStartIso;
    const end = checkOut < input.windowEndIso ? checkOut : input.windowEndIso;
    const nights = nightsBetween(start, end);
    if (Number.isFinite(nights) && nights > 0) occupiedNights += nights;
  }

  const pct = Math.min(100, Math.round((occupiedNights / availableNights) * 100));
  return { occupiedNights, availableNights, pct };
}

export type BookingSummary = {
  revenuePaise: number;
  confirmedBookings: number;
  paidBookings: number;
  pendingBookings: number;
  paidNights: number;
  averageNightlyPaise: number;
};

export function summarizeBookings(
  bookings: ReadonlyArray<
    Pick<StatsBookingRecord, "status" | "paymentStatus" | "totalPaise" | "nights">
  >,
): BookingSummary {
  let revenuePaise = 0;
  let confirmedBookings = 0;
  let paidBookings = 0;
  let pendingBookings = 0;
  let paidNights = 0;
  for (const booking of bookings) {
    if (booking.status === "PENDING") pendingBookings += 1;
    if (isConfirmedBooking(booking)) confirmedBookings += 1;
    if (isPaidBooking(booking)) {
      paidBookings += 1;
      revenuePaise += booking.totalPaise;
      paidNights += Math.max(0, booking.nights);
    }
  }
  return {
    revenuePaise,
    confirmedBookings,
    paidBookings,
    pendingBookings,
    paidNights,
    averageNightlyPaise: paidNights > 0 ? Math.round(revenuePaise / paidNights) : 0,
  };
}
