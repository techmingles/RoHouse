import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationError } from "@/lib/api";
import { lookupBooking } from "@/lib/booking-service";
import {
  lookupEmailSchema,
  BOOKING_REFERENCE_RE,
  normalizeReference,
} from "@/lib/validation/bookings";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { z } from "zod";

const emailFieldSchema = z.object({ email: z.string() });

/**
 * GET /api/bookings/:reference?email= — guest lookup.
 * Requires the matching booking email (case-insensitive) to prevent enumeration.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ reference: string }> },
) {
  const { reference } = await params;

  const limit = checkRateLimit(`lookup:${getClientIp(request)}`, {
    limit: 30,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return apiError(429, "RATE_LIMITED", "Too many lookups. Please wait a minute.", {
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }

  const normalizedRef = normalizeReference(reference ?? "");
  if (!BOOKING_REFERENCE_RE.test(normalizedRef)) {
    return apiError(
      404,
      "NOT_FOUND",
      "We couldn't find a booking with that reference and email.",
    );
  }

  const emailParam = request.nextUrl.searchParams.get("email") ?? "";
  const fieldParsed = emailFieldSchema.safeParse({ email: emailParam });
  if (!fieldParsed.success) {
    return validationError(fieldParsed.error);
  }
  const emailParsed = lookupEmailSchema.safeParse(emailParam);
  if (!emailParsed.success) {
    return apiError(422, "VALIDATION_ERROR", "Enter the email used for the booking.", {
      fields: [{ path: "email", message: "Enter a valid email address." }],
    });
  }

  try {
    const booking = await lookupBooking({
      reference: normalizedRef,
      email: emailParsed.data,
    });
    if (!booking) {
      return apiError(
        404,
        "NOT_FOUND",
        "We couldn't find a booking with that reference and email.",
      );
    }
    return NextResponse.json(booking, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("GET /api/bookings/:reference failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
