import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { getPaymentProvider } from "@/lib/payments";
import { handleRazorpayWebhook } from "@/lib/booking-service";

/**
 * POST /api/webhooks/razorpay — Razorpay webhook receiver.
 *
 * Verifies `X-Razorpay-Signature` (HMAC SHA256 of the raw body with the
 * webhook secret), then applies payment.captured / payment.failed /
 * refund.processed idempotently (event ids recorded in payment_webhook_events).
 * 400 on bad signature; 200 on every handled event (including duplicates and
 * flagged mismatches); 500 only on unexpected errors so Razorpay retries.
 */
export async function POST(request: Request) {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Could not read the webhook body.");
  }

  const provider = getPaymentProvider();
  const signature = request.headers.get("x-razorpay-signature");
  if (!provider.verifyWebhookSignature(rawBody, signature)) {
    return apiError(400, "INVALID_SIGNATURE", "Invalid webhook signature.");
  }

  try {
    const outcome = await handleRazorpayWebhook({
      rawBody,
      eventIdHeader: request.headers.get("x-razorpay-event-id"),
    });
    if (!outcome) {
      return apiError(400, "VALIDATION_ERROR", "Invalid webhook payload.");
    }
    return NextResponse.json(outcome, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("POST /api/webhooks/razorpay failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Webhook processing failed. Please retry the delivery.",
    );
  }
}
