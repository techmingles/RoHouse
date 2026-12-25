import { apiError } from "@/lib/api";
import { getBookingIcs } from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { BOOKING_REFERENCE_RE, normalizeReference } from "@/lib/validation/bookings";

const RATE_LIMIT = { limit: 30, windowMs: 60_000 };

/** GET /api/bookings/:reference/ics — download the stay as an .ics calendar file. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  const limit = checkRateLimit(`booking-ics:${getClientIp(request)}`, RATE_LIMIT);
  if (!limit.allowed) {
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many calendar download requests. Please try again shortly.",
      { retryAfterSeconds: limit.retryAfterSeconds },
    );
  }

  const { reference } = await params;
  const normalizedRef = normalizeReference(reference ?? "");
  if (!BOOKING_REFERENCE_RE.test(normalizedRef)) {
    return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
  }

  try {
    const result = await getBookingIcs(normalizedRef);
    if (!result) {
      return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
    }
    return new Response(result.ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="rohouse-${result.reference}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/bookings/:reference/ics failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
