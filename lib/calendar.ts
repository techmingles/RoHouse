/**
 * Pure calendar-grid math for the availability calendar (client-safe).
 * Months are keyed as `YYYY-MM`; dates as `YYYY-MM-DD`. Weeks start Monday.
 */

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAY_LABELS_MON = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function parseMonth(ym: string): { year: number; monthIndex: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (!Number.isInteger(year) || monthIndex < 0 || monthIndex > 11) return null;
  return { year, monthIndex };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** `YYYY-MM-DD` from numeric parts (month is 1-based). */
export function isoFromParts(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** `YYYY-MM` containing the given date. */
export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** Add (or subtract) months to a `YYYY-MM` key. */
export function addMonths(ym: string, delta: number): string {
  const parsed = parseMonth(ym);
  if (!parsed) return ym;
  const date = new Date(Date.UTC(parsed.year, parsed.monthIndex + delta, 1));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
}

/** "June 2026" */
export function monthLabel(ym: string): string {
  const parsed = parseMonth(ym);
  if (!parsed) return ym;
  return `${MONTH_NAMES[parsed.monthIndex]} ${parsed.year}`;
}

/** Number of calendar days in the month. */
export function daysInMonth(ym: string): number {
  const parsed = parseMonth(ym);
  if (!parsed) return 0;
  return new Date(Date.UTC(parsed.year, parsed.monthIndex + 1, 0)).getUTCDate();
}

/** Weekday index of the 1st with Monday = 0 … Sunday = 6. */
export function firstWeekdayMonday(ym: string): number {
  const parsed = parseMonth(ym);
  if (!parsed) return 0;
  const jsDay = new Date(Date.UTC(parsed.year, parsed.monthIndex, 1)).getUTCDay();
  return (jsDay + 6) % 7;
}

/** All `YYYY-MM-DD` dates in the month, in order. */
export function datesInMonth(ym: string): string[] {
  const parsed = parseMonth(ym);
  if (!parsed) return [];
  const count = daysInMonth(ym);
  return Array.from({ length: count }, (_, index) =>
    isoFromParts(parsed.year, parsed.monthIndex + 1, index + 1),
  );
}

/** Add days to an ISO date (pure UTC math). */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return isoFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Weekday index (Monday = 0 … Sunday = 6) of an ISO date. */
export function weekdayIndexMonday(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return 0;
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (jsDay + 6) % 7;
}

/** Today in IST as `YYYY-MM-DD` (client clock). */
export function todayIsoIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export { MONTH_NAMES, WEEKDAY_LABELS_MON };
