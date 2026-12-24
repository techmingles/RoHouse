import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth-guard";
import { getListingIcs } from "@/lib/admin/calendar";
import { internalError, listingNotFound } from "@/lib/admin/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/admin/listings/:id/ical - whole-listing .ics availability export. */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  try {
    const result = await getListingIcs(id);
    if (!result) return listingNotFound();
    return new Response(result.ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.nickname}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return internalError("GET /api/admin/listings/:id/ical", error);
  }
}
