import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { reorderListingImages } from "@/lib/admin/listings";
import {
  actorFrom,
  internalError,
  invalidFields,
  listingNotFound,
  readJsonBody,
} from "@/lib/admin/route-helpers";
import { reorderImagesSchema } from "@/lib/validation/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/listings/:id/images/reorder - `{ order: [imageId...] }`.
 * The first id becomes the cover; positions are renumbered from 0.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = reorderImagesSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await reorderListingImages(
      id,
      parsed.data.order,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    if (result.status === "invalid") return invalidFields(result.fields);
    invalidateListingsCache();
    return jsonOk({ listing: result.listing }, { cache: "no-store" });
  } catch (error) {
    return internalError("PATCH /api/admin/listings/:id/images/reorder", error);
  }
}
