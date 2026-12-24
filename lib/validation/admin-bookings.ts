import { z } from "zod";
import { addDaysIso, todayInIST } from "@/lib/availability";
import { MAX_BOOKING_NIGHTS } from "@/lib/constants";
import { isValidIsoDate, nightsBetween, normalizeIndianPhone } from "@/lib/utils";
import { isUuid } from "@/lib/validation/admin";
import {
  MAX_CALENDAR_RANGE_DAYS,
  nextMonthStartIso,
  monthStartIso,
} from "@/lib/admin/calendar-calc";

/**
 * Validation + URL query helpers for the admin bookings, calendar, blocks and
 * guests surfaces. Client-safe so filters/boards can share the same parsers.
 */

export const BOOKING_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "UNPAID",
  "PAID",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "FAILED",
] as const;
export type PaymentStatusValue = (typeof PAYMENT_STATUSES)[number];

export const BOOKING_SORTS = [
  "created_desc",
  "created_asc",
  "checkin_asc",
  "checkin_desc",
  "total_desc",
  "total_asc",
] as const;
export type BookingSort = (typeof BOOKING_SORTS)[number];

export const BLOCK_REASONS = ["BLOCK", "MAINTENANCE", "OWNER_STAY"] as const;
export type BlockReasonValue = (typeof BLOCK_REASONS)[number];

export const ADMIN_BOOKINGS_PER_PAGE = 10;
export const ADMIN_GUESTS_PER_PAGE = 10;

const isoDate = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), "Use a valid date in YYYY-MM-DD format.");

const optionalIsoDate = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || isValidIsoDate(value),
    "Use a valid date in YYYY-MM-DD format.",
  );

function readParam(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
  key: string,
): string {
  if (params instanceof URLSearchParams) return (params.get(key) ?? "").trim();
  const value = params[key];
  const first = Array.isArray(value) ? value[0] : value;
  return (first ?? "").trim();
}

/** Collect non-empty known query params for strict API parsing. */
export function adminBookingParamsToObject(
  params: URLSearchParams,
): Record<string, string> {
  const raw: Record<string, string> = {};
  const keys = [
    "status",
    "paymentStatus",
    "listingId",
    "from",
    "to",
    "q",
    "sort",
    "page",
  ];
  for (const key of keys) {
    const value = params.get(key);
    if (value !== null && value.trim() !== "") raw[key] = value.trim();
  }
  return raw;
}

// ─────────────────────────────────────────────────────────────────────────────
// Bookings list query
// ─────────────────────────────────────────────────────────────────────────────

export const adminBookingQuerySchema = z
  .object({
    status: z.enum(["ALL", ...BOOKING_STATUSES]).default("ALL"),
    paymentStatus: z.enum(["ALL", ...PAYMENT_STATUSES]).default("ALL"),
    listingId: z
      .string()
      .trim()
      .refine((value) => value === "" || isUuid(value), "Invalid listing id.")
      .default(""),
    from: optionalIsoDate.default(""),
    to: optionalIsoDate.default(""),
    q: z.string().trim().max(120).default(""),
    sort: z.enum(BOOKING_SORTS).default("created_desc"),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.to < value.from) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "End date must be on or after start date.",
      });
    }
  });

export type AdminBookingQuery = z.infer<typeof adminBookingQuerySchema>;

/** Tolerant parser for the bookings page (bad filters fall back to defaults). */
export function parseAdminBookingQuery(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): AdminBookingQuery {
  const rawStatus = readParam(params, "status").toUpperCase();
  const status = (BOOKING_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as BookingStatusValue)
    : "ALL";
  const rawPayment = readParam(params, "paymentStatus").toUpperCase();
  const paymentStatus = (PAYMENT_STATUSES as readonly string[]).includes(rawPayment)
    ? (rawPayment as PaymentStatusValue)
    : "ALL";
  const rawListingId = readParam(params, "listingId");
  const listingId = isUuid(rawListingId) ? rawListingId : "";
  const rawFrom = readParam(params, "from");
  const from = isValidIsoDate(rawFrom) ? rawFrom : "";
  const rawTo = readParam(params, "to");
  const to = isValidIsoDate(rawTo) && (!from || rawTo >= from) ? rawTo : "";
  const rawSort = readParam(params, "sort");
  const sort = (BOOKING_SORTS as readonly string[]).includes(rawSort)
    ? (rawSort as BookingSort)
    : "created_desc";
  const rawPage = Number(readParam(params, "page") || "1");
  const page =
    Number.isFinite(rawPage) && Number.isInteger(rawPage) && rawPage >= 1
      ? Math.min(rawPage, 10_000)
      : 1;
  return {
    status,
    paymentStatus,
    listingId,
    from,
    to,
    q: readParam(params, "q").slice(0, 120),
    sort,
    page,
  };
}

/** Build `/admin/bookings?...` URLs, omitting defaults so links stay clean. */
export function adminBookingsHref(query: AdminBookingQuery): string {
  const params = new URLSearchParams();
  if (query.status !== "ALL") params.set("status", query.status);
  if (query.paymentStatus !== "ALL") params.set("paymentStatus", query.paymentStatus);
  if (query.listingId) params.set("listingId", query.listingId);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.q) params.set("q", query.q);
  if (query.sort !== "created_desc") params.set("sort", query.sort);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/admin/bookings?${search}` : "/admin/bookings";
}

// ─────────────────────────────────────────────────────────────────────────────
// Manual booking + booking mutations
// ─────────────────────────────────────────────────────────────────────────────

function refineStayDates(
  value: { checkIn: string; checkOut: string },
  ctx: z.RefinementCtx,
): void {
  const nights = nightsBetween(value.checkIn, value.checkOut);
  if (!Number.isFinite(nights) || nights <= 0) {
    ctx.addIssue({
      code: "custom",
      path: ["checkOut"],
      message: "Check-out must be after check-in.",
    });
  } else if (nights > MAX_BOOKING_NIGHTS) {
    ctx.addIssue({
      code: "custom",
      path: ["checkOut"],
      message: `Stays longer than ${MAX_BOOKING_NIGHTS} nights are not supported.`,
    });
  }
}

export const manualBookingSchema = z
  .object({
    listingId: z
      .string()
      .trim()
      .refine((value) => isUuid(value), "Choose a stay to book."),
    guest: z.object({
      name: z
        .string()
        .trim()
        .min(2, "Enter the guest's full name.")
        .max(100, "Name is too long."),
      email: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email("Enter a valid email address.")),
      phone: z
        .string()
        .trim()
        .min(1, "Enter a mobile number.")
        .transform((value, ctx) => {
          const normalized = normalizeIndianPhone(value);
          if (!normalized) {
            ctx.addIssue({
              code: "custom",
              message: "Enter a valid 10-digit Indian mobile number.",
            });
            return z.NEVER;
          }
          return normalized;
        }),
    }),
    checkIn: isoDate,
    checkOut: isoDate,
    adults: z.coerce.number().int().min(1).max(50),
    children: z.coerce.number().int().min(0).max(50).default(0),
    infants: z.coerce.number().int().min(0).max(20).default(0),
    notes: z
      .string()
      .trim()
      .max(1000, "Notes must be 1,000 characters or fewer.")
      .optional()
      .transform((value) => (value ? value : undefined)),
  })
  .superRefine(refineStayDates);

export type ManualBookingInput = z.infer<typeof manualBookingSchema>;

export const adminBookingUpdateSchema = z
  .object({
    notes: z
      .string()
      .trim()
      .max(2000, "Notes must be 2,000 characters or fewer.")
      .nullable()
      .optional()
      .transform((value) =>
        value === undefined ? undefined : value === null || value === "" ? null : value,
      ),
    status: z
      .enum(["CONFIRMED", "COMPLETED"], {
        message:
          "Status can be set to CONFIRMED or COMPLETED. Use cancel to cancel a booking.",
      })
      .optional(),
    checkIn: isoDate.optional(),
    checkOut: isoDate.optional(),
  })
  .superRefine((value, ctx) => {
    const hasAny =
      value.notes !== undefined ||
      value.status !== undefined ||
      value.checkIn !== undefined ||
      value.checkOut !== undefined;
    if (!hasAny) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: "Provide notes, a status, or both check-in and check-out dates.",
      });
      return;
    }
    const hasIn = value.checkIn !== undefined;
    const hasOut = value.checkOut !== undefined;
    if (hasIn !== hasOut) {
      ctx.addIssue({
        code: "custom",
        path: [hasIn ? "checkOut" : "checkIn"],
        message: "Provide both check-in and check-out dates.",
      });
      return;
    }
    if (hasIn && hasOut && value.checkIn && value.checkOut) {
      refineStayDates({ checkIn: value.checkIn, checkOut: value.checkOut }, ctx);
    }
  });

export type AdminBookingUpdateInput = z.infer<typeof adminBookingUpdateSchema>;

export const adminBookingCancelSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(2, "Add a short reason for the cancellation.")
    .max(300, "Reason must be 300 characters or fewer."),
  refund: z.boolean().default(false),
});

export type AdminBookingCancelInput = z.infer<typeof adminBookingCancelSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Listing blocks
// ─────────────────────────────────────────────────────────────────────────────

export const placeBlockSchema = z
  .object({
    startDate: isoDate,
    endDate: isoDate,
    reason: z.enum(BLOCK_REASONS).default("BLOCK"),
    note: z
      .string()
      .trim()
      .max(300, "Note must be 300 characters or fewer.")
      .nullable()
      .optional()
      .transform((value) => (value ? value : null)),
  })
  .superRefine((value, ctx) => {
    const nights = nightsBetween(value.startDate, value.endDate);
    if (!Number.isFinite(nights) || nights <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be after start date.",
      });
    } else if (nights > MAX_CALENDAR_RANGE_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: `Blocks can be at most ${MAX_CALENDAR_RANGE_DAYS} nights long.`,
      });
    }
  });

export type PlaceBlockInput = z.infer<typeof placeBlockSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Calendar query
// ─────────────────────────────────────────────────────────────────────────────

export const adminCalendarQuerySchema = z.object({
  from: optionalIsoDate.optional(),
  to: optionalIsoDate.optional(),
  listingId: z
    .string()
    .trim()
    .refine((value) => value === "" || isUuid(value), "Invalid listing id.")
    .optional(),
});

export type CalendarQueryInput = z.infer<typeof adminCalendarQuerySchema>;

export type AdminCalendarQuery = {
  from: string;
  to: string;
  /** Empty string means every non-archived listing. */
  listingId: string;
};

export function resolveCalendarRange(
  input: CalendarQueryInput,
  now: Date = new Date(),
):
  | { ok: true; value: AdminCalendarQuery }
  | { ok: false; fields: Array<{ path: string; message: string }> } {
  const today = todayInIST(now);
  const from = input.from ? input.from : today;
  const fields: Array<{ path: string; message: string }> = [];
  if (input.to) {
    if (input.to <= from) {
      fields.push({ path: "to", message: "End date must be after start date." });
    } else if (nightsBetween(from, input.to) > MAX_CALENDAR_RANGE_DAYS) {
      fields.push({
        path: "to",
        message: `Calendar range can be at most ${MAX_CALENDAR_RANGE_DAYS} days.`,
      });
    }
  }
  if (fields.length > 0) return { ok: false, fields };
  const to = input.to ? input.to : addDaysIso(from, 30);
  const listingId = input.listingId && isUuid(input.listingId) ? input.listingId : "";
  return { ok: true, value: { from, to, listingId } };
}

/** Tolerant parser for the calendar page (defaults to the current month). */
export function parseAdminCalendarQuery(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
  now: Date = new Date(),
): AdminCalendarQuery {
  const today = todayInIST(now);
  const rawFrom = readParam(params, "from");
  const rawTo = readParam(params, "to");
  const rawListingId = readParam(params, "listingId");
  const hasFrom = isValidIsoDate(rawFrom);
  const from = hasFrom ? rawFrom : monthStartIso(today);
  let to: string;
  if (isValidIsoDate(rawTo) && rawTo > from) {
    const nights = nightsBetween(from, rawTo);
    to =
      nights > MAX_CALENDAR_RANGE_DAYS
        ? addDaysIso(from, MAX_CALENDAR_RANGE_DAYS)
        : rawTo;
  } else {
    to = hasFrom ? addDaysIso(from, 30) : nextMonthStartIso(from);
  }
  return {
    from,
    to,
    listingId: isUuid(rawListingId) ? rawListingId : "",
  };
}

/** Build `/admin/calendar?...` URLs for month navigation and filters. */
export function adminCalendarHref(query: AdminCalendarQuery): string {
  const params = new URLSearchParams();
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.listingId) params.set("listingId", query.listingId);
  const search = params.toString();
  return search ? `/admin/calendar?${search}` : "/admin/calendar";
}

// ─────────────────────────────────────────────────────────────────────────────
// Guests query
// ─────────────────────────────────────────────────────────────────────────────

export const adminGuestQuerySchema = z.object({
  q: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type AdminGuestQuery = z.infer<typeof adminGuestQuerySchema>;

export function adminGuestParamsToObject(
  params: URLSearchParams,
): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const key of ["q", "page"]) {
    const value = params.get(key);
    if (value !== null && value.trim() !== "") raw[key] = value.trim();
  }
  return raw;
}

/** Tolerant parser for the guests page. */
export function parseAdminGuestQuery(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): AdminGuestQuery {
  const rawPage = Number(readParam(params, "page") || "1");
  const page =
    Number.isFinite(rawPage) && Number.isInteger(rawPage) && rawPage >= 1
      ? Math.min(rawPage, 10_000)
      : 1;
  return {
    q: readParam(params, "q").slice(0, 120),
    page,
  };
}

/** Build `/admin/guests?...` URLs, omitting defaults so links stay clean. */
export function adminGuestsHref(query: AdminGuestQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/admin/guests?${search}` : "/admin/guests";
}
