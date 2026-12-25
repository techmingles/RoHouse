import { NextResponse } from "next/server";
import { apiError, validationError } from "@/lib/api";
import { DEFAULT_SERVICE_FEE_PCT, DEFAULT_TAX_PCT } from "@/lib/constants";
import { priceQuoteSchema } from "@/lib/validation/bookings";
import { quoteListingStay } from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { PriceQuote } from "@/lib/booking-types";

const RATE_LIMIT = { limit: 60, windowMs: 60_000 };

/**
 * POST /api/listings/:id/price — server-authoritative stay quote.
 * Accepts listing id (UUID) or slug. Never cached.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slug || slug.length > 200) {
    return apiError(404, "NOT_FOUND", "We couldn't find that stay.");
  }

  const limit = checkRateLimit(`price:${getClientIp(request)}`, RATE_LIMIT);
  if (!limit.allowed) {
    return apiError(429, "RATE_LIMITED", "Too many price requests. Please slow down.", {
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fields: [{ path: "", message: "Request body must be valid JSON." }],
    });
  }

  const parsed = priceQuoteSchema.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  try {
    const result = await quoteListingStay({
      listingRef: slug,
      input: parsed.data,
    });
    if (result.ok) {
      return NextResponse.json(result.quote, {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (result.notFound) {
      return apiError(404, "NOT_FOUND", "We couldn't find that stay.");
    }

    const fallbackQuote: PriceQuote = result.quote ?? {
      available: false,
      nights: 0,
      nightlyBreakdown: [],
      nightlyTotalPaise: 0,
      discountPaise: 0,
      extraGuestFeePaise: 0,
      cleaningFeePaise: 0,
      serviceFeePaise: 0,
      taxPaise: 0,
      serviceFeePct: DEFAULT_SERVICE_FEE_PCT,
      taxPct: DEFAULT_TAX_PCT,
      totalPaise: 0,
      totalFormatted: "₹0",
      currency: "INR",
      minNights: 0,
    };

    // 409 DATE_UNAVAILABLE / 422 MIN_NIGHTS / MAX_GUESTS: same quote shape + error.
    return NextResponse.json(
      {
        ...fallbackQuote,
        error: {
          code: result.code,
          message: result.message,
          details: result.details,
        },
      },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("POST /api/listings/:id/price failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
