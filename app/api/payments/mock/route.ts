import { z } from "zod";
import { NextResponse } from "next/server";
import { apiError, validationError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { createMockPaymentSuccess, isMockPaymentMode } from "@/lib/payments";
import { expireStaleHolds } from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { normalizeReference } from "@/lib/validation/bookings";

const RATE_LIMIT = { limit: 30, windowMs: 60_000 };

const bodySchema = z.object({
  bookingReference: z.string().trim().min(1).max(40),
  method: z.enum(["upi", "card"]).optional(),
});

/**
 * POST /api/payments/mock — stand-in for the Razorpay Checkout script in the
 * built-in simulated mode (placeholder keys only). Returns the same signed
 * `{ order_id, payment_id, signature }` payload Checkout hands the browser,
 * so the real POST /api/payments/verify signature check still runs.
 */
export async function POST(request: Request) {
  const limit = checkRateLimit(`payments-mock:${getClientIp(request)}`, RATE_LIMIT);
  if (!limit.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many payment attempts. Please try again shortly.",
      { retryAfterSeconds: limit.retryAfterSeconds },
    );
  }

  if (!isMockPaymentMode()) {
    return apiError(
      404,
      "NOT_FOUND",
      "Simulated checkout is only available when Razorpay test keys are not configured.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fields: [{ path: "", message: "Request body must be valid JSON." }],
    });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return validationError(parsed.error);

  const reference = normalizeReference(parsed.data.bookingReference);
  const now = new Date();
  await expireStaleHolds(now, { reference }).catch(() => undefined);

  const booking = await prisma.booking.findUnique({
    where: { reference },
    select: { status: true, paymentOrderId: true, expiresAt: true, totalPaise: true },
  });
  if (!booking) {
    return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
  }
  if (
    booking.status !== "PENDING" ||
    !booking.paymentOrderId ||
    (booking.expiresAt && booking.expiresAt.getTime() <= now.getTime())
  ) {
    return apiError(
      409,
      "CONFLICT",
      "This booking hold has expired or was already processed. Please start a new booking.",
    );
  }

  const payload = createMockPaymentSuccess(booking.paymentOrderId);
  if (!payload) {
    return apiError(409, "CONFLICT", "Simulated checkout is not available.");
  }

  return NextResponse.json(
    {
      ...payload,
      amountPaise: booking.totalPaise,
      method: parsed.data.method ?? "upi",
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
