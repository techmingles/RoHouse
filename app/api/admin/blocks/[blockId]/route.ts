import type { NextRequest } from "next/server";
import { apiError, jsonOk } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { deleteListingBlock } from "@/lib/admin/calendar";
import { actorFrom, internalError } from "@/lib/admin/route-helpers";

type RouteContext = { params: Promise<{ blockId: string }> };

/** DELETE /api/admin/blocks/:blockId - unblock a range and reopen the dates. */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { blockId } = await params;

  try {
    const result = await deleteListingBlock(blockId, actorFrom(guard.user, request));
    if (result.kind === "NOT_FOUND") {
      return apiError(404, "NOT_FOUND", "We couldn't find that date block.");
    }
    invalidateListingsCache();
    return jsonOk(
      { deletedId: result.blockId, listingId: result.listingId },
      { cache: "no-store" },
    );
  } catch (error) {
    return internalError("DELETE /api/admin/blocks/:blockId", error);
  }
}
