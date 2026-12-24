import { addDaysIso, todayInIST } from "@/lib/availability";
import { addMonths, isoFromParts, monthKeyOf, MONTH_NAMES } from "@/lib/calendar";
import { nightsBetween } from "@/lib/utils";

/**
 * Pure calendar-board math shared by the admin calendar API, page and board
 * component. Client-safe (no Prisma / Node imports).
 *
 * Ranges are half-open calendar-date windows `[from, to)` in IST, matching
 * bookings and listing blocks.
 */

export const MAX_CALENDAR_RANGE_DAYS = 92;
export const DEFAULT_CALENDAR_DAYS = 30;

/** First day (`YYYY-MM-01`) of the month containing `isoDate`. */
export function monthStartIso(isoDate: string): string {
  const ym = monthKeyOf(isoDate);
  return `${ym}-01`;
}

/** First day of the month after the one containing `isoDate`. */
export function nextMonthStartIso(isoDate: string): string {
  const next = addMonths(monthKeyOf(isoDate), 1);
  return `${next}-01`;
}

/** Every calendar date in `[from, to)`, in order. */
export function buildCalendarDays(from: string, to: string): string[] {
  const nights = nightsBetween(from, to);
  if (!Number.isFinite(nights) || nights <= 0) return [];
  const days: string[] = [];
  for (let index = 0; index < nights; index += 1) {
    const day = addDaysIso(from, index);
    if (!day) break;
    days.push(day);
  }
  return days;
}

/** Clip a half-open range to `[windowFrom, windowTo)`; null when outside. */
export function clipRangeToWindow(
  startDate: string,
  endDate: string,
  windowFrom: string,
  windowTo: string,
): { startDate: string; endDate: string } | null {
  const start = startDate < windowFrom ? windowFrom : startDate;
  const end = endDate > windowTo ? windowTo : endDate;
  if (!(end > start)) return null;
  return { startDate: start, endDate: end };
}

/** True when two half-open `[start, end)` calendar-date ranges overlap. */
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate < b.endDate && a.endDate > b.startDate;
}

function parseIso(
  isoDate: string,
): { year: number; monthIndex: number; day: number } | null {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  return { year, monthIndex: month - 1, day };
}

/**
 * Human label for a calendar window: "December 2026" for a whole month, or
 * "24 Nov – 23 Dec 2026" / "24 Dec 2026 – 23 Jan 2027" for arbitrary windows.
 */
export function calendarRangeLabel(from: string, to: string): string {
  const start = parseIso(from);
  const endDayIso = addDaysIso(to, -1);
  const end = parseIso(endDayIso);
  if (!start || !end) return "";
  const startMonth = MONTH_NAMES[start.monthIndex] ?? "";
  const endMonth = MONTH_NAMES[end.monthIndex] ?? "";
  if (start.year === end.year && start.monthIndex === end.monthIndex) {
    return `${startMonth} ${start.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${startMonth} – ${end.day} ${endMonth} ${start.year}`;
  }
  return `${start.day} ${startMonth} ${start.year} – ${end.day} ${endMonth} ${end.year}`;
}

/** Default page range: the whole current IST month. */
export function defaultCalendarMonth(now: Date = new Date()): {
  from: string;
  to: string;
} {
  const today = todayInIST(now);
  const from = monthStartIso(today);
  return { from, to: nextMonthStartIso(from) };
}

/** Previous / next month windows for the calendar's month navigation. */
export function prevCalendarMonth(from: string): { from: string; to: string } {
  const prevKey = addMonths(monthKeyOf(from), -1);
  const [year = 1970, month = 1] = prevKey.split("-").map(Number);
  const start = isoFromParts(year, month, 1);
  return { from: start, to: nextMonthStartIso(start) };
}

export function nextCalendarMonth(from: string): { from: string; to: string } {
  const start = nextMonthStartIso(from);
  return { from: start, to: nextMonthStartIso(start) };
}
