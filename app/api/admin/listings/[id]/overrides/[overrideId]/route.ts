import type { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { deletePriceOverride } from "@/lib/admin/listings";
import { actorFrom, internalError, listingNotFound } from "@/lib/admin/route-helpers";

type RouteContext = { params: Promise<{ id: string; overrideId: string }> };

/** DELETE /api/admin/listings/:id/overrides/:overrideId - remove a seasonal rate. */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id, overrideId } = await params;

  try {
    const result = await deletePriceOverride(
      id,
      overrideId,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    invalidateListingsCache();
    return jsonOk(
      { listing: result.listing, deletedId: result.deletedId },
      { cache: "no-store" },
    );
  } catch (error) {
    return internalError("DELETE /api/admin/listings/:id/overrides/:overrideId", error);
  }
}
