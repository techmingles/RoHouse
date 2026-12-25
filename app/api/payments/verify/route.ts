import { NextResponse } from "next/server";
import { apiError, validationError } from "@/lib/api";
import { verifyPaymentSchema } from "@/lib/validation/bookings";
import { verifyBookingPayment } from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const RATE_LIMIT = { limit: 30, windowMs: 60_000 };

/**
 * POST /api/payments/verify — verify the Razorpay Checkout signature
 * (HMAC SHA256 of `order_id|payment_id`), confirm the order belongs to the
 * booking, then mark it CONFIRMED + PAID and send the confirmation email.
 */
export async function POST(request: Request) {
  const limit = checkRateLimit(`payments-verify:${getClientIp(request)}`, RATE_LIMIT);
  if (!limit.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many payment verification attempts. Please try again shortly.",
      { retryAfterSeconds: limit.retryAfterSeconds },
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

  const parsed = verifyPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  try {
    const result = await verifyBookingPayment(parsed.data);
    if (result.ok) {
      return NextResponse.json(
        { status: result.status, reference: result.reference },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }
    return apiError(result.httpStatus, result.code, result.message);
  } catch (error) {
    console.error("POST /api/payments/verify failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
