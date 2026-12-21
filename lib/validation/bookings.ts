import { z } from "zod";
import { isValidIsoDate, nightsBetween, normalizeIndianPhone } from "@/lib/utils";

const isoDate = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), "Use a valid date in YYYY-MM-DD format");

const stayFields = {
  checkIn: isoDate,
  checkOut: isoDate,
  adults: z.coerce.number().int().min(1).max(50),
  children: z.coerce.number().int().min(0).max(50).default(0),
  infants: z.coerce.number().int().min(0).max(20).default(0),
};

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
  } else if (nights > 365) {
    ctx.addIssue({
      code: "custom",
      path: ["checkOut"],
      message: "Stays longer than 365 nights are not supported.",
    });
  }
}

/** POST /api/listings/:id/price body. */
export const priceQuoteSchema = z
  .object(stayFields)
  .superRefine(refineStayDates);

export type PriceQuoteInput = z.infer<typeof priceQuoteSchema>;

/** POST /api/bookings body. */
export const createBookingSchema = z
  .object({
    listingId: z.string().trim().min(1, "Choose a stay to book.").max(200),
    ...stayFields,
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
    notes: z
      .string()
      .trim()
      .max(1000, "Notes must be 1,000 characters or fewer.")
      .optional()
      .transform((value) => (value ? value : undefined)),
    acceptPolicy: z
      .boolean()
      .refine((value) => value === true, "Please accept the cancellation policy."),
  })
  .superRefine(refineStayDates);

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

/** POST /api/payments/verify body. */
export const verifyPaymentSchema = z.object({
  bookingReference: z.string().trim().min(1).max(40),
  razorpayPaymentId: z.string().trim().min(1).max(120),
  razorpayOrderId: z.string().trim().min(1).max(120),
  razorpaySignature: z.string().trim().min(1).max(256),
});

export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;

/** POST /api/bookings/:reference/cancel body (optional). */
export const cancelBookingSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(300, "Reason must be 300 characters or fewer.")
      .optional(),
  })
  .optional()
  .transform((value) => value ?? {});

/** Query param for GET /api/bookings/:reference?email= */
export const lookupEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter the email used for the booking."));

/** Reference format: RH-XXXXXX */
export const BOOKING_REFERENCE_RE = /^RH-[A-Z0-9]{6}$/;

export function normalizeReference(value: string): string {
  return value.trim().toUpperCase();
}
