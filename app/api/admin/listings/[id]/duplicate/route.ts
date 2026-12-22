import type { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { duplicateAdminListing } from "@/lib/admin/listings";
import { actorFrom, internalError, listingNotFound } from "@/lib/admin/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/listings/:id/duplicate - copy fields + images + amenities
 * into a new DRAFT with slug `-copy`. Overrides/blocks/bookings are not copied.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  try {
    const result = await duplicateAdminListing(id, actorFrom(guard.user, request));
    if (result.status === "not_found") return listingNotFound();
    invalidateListingsCache();
    return jsonOk({ listing: result.listing }, { status: 201, cache: "no-store" });
  } catch (error) {
    return internalError("POST /api/admin/listings/:id/duplicate", error);
  }
}
