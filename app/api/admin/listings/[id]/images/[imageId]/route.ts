import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { deleteListingImage, updateListingImageAlt } from "@/lib/admin/listings";
import {
  actorFrom,
  internalError,
  listingNotFound,
  readJsonBody,
} from "@/lib/admin/route-helpers";
import { imageAltSchema } from "@/lib/validation/admin";

type RouteContext = { params: Promise<{ id: string; imageId: string }> };

/**
 * PATCH /api/admin/listings/:id/images/:imageId - update alt text.
 * (Beyond the spec table; needed for the ImageUploader's alt input.)
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id, imageId } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = imageAltSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await updateListingImageAlt(
      id,
      imageId,
      parsed.data.alt,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    invalidateListingsCache();
    return jsonOk({ listing: result.listing }, { cache: "no-store" });
  } catch (error) {
    return internalError("PATCH /api/admin/listings/:id/images/:imageId", error);
  }
}

/** DELETE /api/admin/listings/:id/images/:imageId - removes a photo. */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id, imageId } = await params;

  try {
    const result = await deleteListingImage(
      id,
      imageId,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    invalidateListingsCache();
    return jsonOk(
      { listing: result.listing, deletedId: result.deletedId },
      { cache: "no-store" },
    );
  } catch (error) {
    return internalError("DELETE /api/admin/listings/:id/images/:imageId", error);
  }
}
