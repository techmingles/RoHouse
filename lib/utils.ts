import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind classes with conflict resolution. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const INR_FORMATTER_DECIMALS = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format integer paise as Indian rupees with Indian digit grouping.
 * formatINR(1500000) → "₹15,000"; formatINR(12500000) → "₹1,25,000".
 * Amounts are always integer paise at rest; this is display-only.
 */
export function formatINR(paise: number, options: { decimals?: boolean } = {}): string {
  if (!Number.isFinite(paise)) return "₹0";
  const rupees = paise / 100;
  return options.decimals
    ? INR_FORMATTER_DECIMALS.format(rupees)
    : INR_FORMATTER.format(rupees);
}

/** Convert major rupees (e.g. from a form input) to integer paise. */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function utcDayFromIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(Number(y ?? 0), Number(m ?? 1) - 1, Number(d ?? 1));
}

/**
 * Number of nights between two calendar dates (YYYY-MM-DD).
 * Pure UTC day math — immune to DST/timezone drift. Returns NaN for bad input.
 */
export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut)) return NaN;
  return Math.round(
    (utcDayFromIsoDate(checkOut) - utcDayFromIsoDate(checkIn)) / 86_400_000,
  );
}

/** True for a valid YYYY-MM-DD that represents a real calendar day. */
export function isValidIsoDate(value: string): boolean {
  if (!DATE_ONLY_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Parse a YYYY-MM-DD calendar date as IST midnight (so en-IN formatting never
 * shifts the day). Non-date strings are parsed as normal timestamps.
 */
function toIstDate(value: Date | string): Date {
  if (value instanceof Date) return value;
  if (DATE_ONLY_RE.test(value)) return new Date(`${value}T00:00:00+05:30`);
  return new Date(value);
}

/** e.g. "12 Jun 2026" (default), "Fri, 12 Jun 2026" (long). Times in IST. */
export function formatDateIST(
  value: Date | string,
  style: "medium" | "long" = "medium",
): string {
  const date = toIstDate(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
  if (style === "medium") return day;
  const weekday = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(date);
  return `${weekday}, ${day}`;
}

/** e.g. "12–17 Jun 2026" for a stay; falls back gracefully if either date is bad. */
export function formatDateRangeIST(checkIn: string, checkOut: string): string {
  if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut)) return "";
  const start = toIstDate(checkIn);
  const end = toIstDate(checkOut);
  const sameMonth =
    start.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      month: "short",
      year: "numeric",
    }) ===
    end.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      month: "short",
      year: "numeric",
    });
  const dayFmt = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
  });
  if (sameMonth && checkIn !== checkOut) {
    return `${dayFmt.format(start)}–${formatDateIST(end)}`;
  }
  return `${formatDateIST(start)} – ${formatDateIST(end)}`;
}

/** Current timestamp in IST, e.g. "12 Jun 2026, 3:45 pm". */
export function formatDateTimeIST(value: Date | string): string {
  const date = toIstDate(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/** "15:00" / "13:00" → "1:00 pm" (IST wall-clock time, no conversion). */
export function formatTimeLabel(time: string): string {
  const [h, m] = time.split(":").map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m))
    return time;
  const suffix = h >= 12 ? "pm" : "am";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/**
 * Normalize an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Accepts "9876543210", "+91 98765 43210", "09876543210", "919876543210".
 * Returns null when it is not a valid 10-digit Indian mobile (starts 6–9).
 */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  let local = digits;
  if (local.length === 12 && local.startsWith("91")) local = local.slice(2);
  else if (local.length === 11 && local.startsWith("0")) local = local.slice(1);
  if (!/^[6-9]\d{9}$/.test(local)) return null;
  return `+91${local}`;
}

/** "+919876543210" → "+91 98765 43210" for display. */
export function formatIndianPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const digits = e164.replace(/\D/g, "");
  const local =
    digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (local.length !== 10) return e164;
  return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
}
