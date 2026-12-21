import { apiError } from "@/lib/api";
import { getBookingIcs } from "@/lib/booking-service";
import { BOOKING_REFERENCE_RE, normalizeReference } from "@/lib/validation/bookings";

/** GET /api/bookings/:reference/ics — download the stay as an .ics calendar file. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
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
