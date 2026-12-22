import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { cancelBooking } from "@/lib/booking-service";
import {
  BOOKING_REFERENCE_RE,
  cancelBookingSchema,
  normalizeReference,
} from "@/lib/validation/bookings";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const RATE_LIMIT = { limit: 5, windowMs: 60 * 60_000 };

/** POST /api/bookings/:reference/cancel — guest self-cancel within policy window. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reference: string }> },
) {
  const limit = checkRateLimit(`cancel:${getClientIp(request)}`, RATE_LIMIT);
  if (!limit.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many cancellation attempts. Please try again later.",
      {
        retryAfterSeconds: limit.retryAfterSeconds,
      },
    );
  }

  const { reference } = await params;
  const normalizedRef = normalizeReference(reference ?? "");
  if (!BOOKING_REFERENCE_RE.test(normalizedRef)) {
    return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
  }

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    rawBody = "";
  }
  let body: unknown = {};
  if (rawBody.trim().length > 0) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
        fields: [{ path: "", message: "Request body must be valid JSON." }],
      });
    }
  }

  const parsed = cancelBookingSchema.safeParse(body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await cancelBooking({
      reference: normalizedRef,
      reason: parsed.data.reason,
    });
    if (result.ok) {
      return jsonOk(result.result, { cache: "no-store" });
    }
    if (result.kind === "NOT_FOUND") {
      return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
    }
    if (result.kind === "NOT_ALLOWED") {
      return apiError(409, "CANCELLATION_NOT_ALLOWED", result.message);
    }
    return apiError(409, "CONFLICT", result.message);
  } catch (error) {
    console.error("POST /api/bookings/:reference/cancel failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
