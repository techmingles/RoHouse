import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationError } from "@/lib/api";
import { createBookingSchema } from "@/lib/validation/bookings";
import { createBooking } from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  getIdempotentEntry,
  hashRequestBody,
  isValidIdempotencyKey,
  saveIdempotentEntry,
} from "@/lib/idempotency";
import type { CreateBookingResponse } from "@/lib/booking-types";

const RATE_LIMIT = { limit: 5, windowMs: 10 * 60_000 };
const IDEMPOTENCY_SCOPE = "POST /api/bookings";

/**
 * POST /api/bookings — create a PENDING hold + Razorpay Order.
 * Serializable transaction + row lock makes concurrent attempts for the same
 * dates safe (one succeeds, the other gets 409).
 */
export async function POST(request: NextRequest) {
  const limit = checkRateLimit(`bookings:${getClientIp(request)}`, RATE_LIMIT);
  if (!limit.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many booking attempts. Please wait a few minutes and try again.",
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

  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  const idempotencyHeader = request.headers.get("idempotency-key");
  let idempotencyKey: string | null = null;
  let requestHash = "";
  if (idempotencyHeader !== null) {
    if (!isValidIdempotencyKey(idempotencyHeader)) {
      return apiError(
        422,
        "VALIDATION_ERROR",
        "Please check the highlighted fields.",
        {
          fields: [
            {
              path: "Idempotency-Key",
              message: "Idempotency-Key must be 8–200 characters.",
            },
          ],
        },
      );
    }
    idempotencyKey = idempotencyHeader.trim();
    requestHash = hashRequestBody(parsed.data);
    const cached = getIdempotentEntry(IDEMPOTENCY_SCOPE, idempotencyKey);
    if (cached) {
      if (cached.requestHash !== requestHash) {
        return apiError(
          409,
          "CONFLICT",
          "This Idempotency-Key was already used for a different booking request.",
        );
      }
      return NextResponse.json(cached.body, {
        status: cached.status,
        headers: {
          "Cache-Control": "no-store",
          "Idempotency-Replayed": "true",
        },
      });
    }
  }

  try {
    const result = await createBooking(parsed.data);
    if (result.ok) {
      const responseBody: CreateBookingResponse = {
        bookingReference: result.booking.reference,
        razorpayOrderId: result.orderId,
        razorpayKeyId: result.keyId,
        amountPaise: result.booking.totalPaise,
        currency: "INR",
        prefill: {
          name: parsed.data.guest.name,
          email: parsed.data.guest.email.toLowerCase(),
          contact: parsed.data.guest.phone,
        },
        expiresAt: result.booking.expiresAt.toISOString(),
        mock: result.mock,
      };
      if (idempotencyKey) {
        saveIdempotentEntry(IDEMPOTENCY_SCOPE, idempotencyKey, {
          requestHash,
          status: 201,
          body: responseBody,
        });
      }
      return NextResponse.json(responseBody, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    }

    switch (result.kind) {
      case "NOT_FOUND":
        return apiError(404, "NOT_FOUND", result.message);
      case "UNAVAILABLE":
        return apiError(
          result.code === "DATE_UNAVAILABLE" ? 409 : 422,
          result.code,
          result.message,
          result.details,
        );
      case "CONFLICT":
        return apiError(409, "CONFLICT", result.message);
      case "PAYMENT_FAILED":
        return apiError(502, "PAYMENT_FAILED", result.message);
    }
  } catch (error) {
    console.error("POST /api/bookings failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
