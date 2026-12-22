import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import {
  archiveOrDeleteAdminListing,
  getAdminListing,
  updateAdminListing,
} from "@/lib/admin/listings";
import {
  actorFrom,
  internalError,
  invalidFields,
  listingNotFound,
  readJsonBody,
} from "@/lib/admin/route-helpers";
import { adminListingUpdateSchema } from "@/lib/validation/admin";

const NO_STORE = "no-store";
type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/admin/listings/:id - full admin record (drafts included). */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  try {
    const listing = await getAdminListing(id);
    if (!listing) return listingNotFound();
    return jsonOk({ listing }, { cache: NO_STORE });
  } catch (error) {
    return internalError("GET /api/admin/listings/:id", error);
  }
}

/**
 * PATCH /api/admin/listings/:id - partial update. Setting `status: "PUBLISHED"`
 * (or editing an already published listing) runs the publish checklist against
 * the merged state; failures return 422 with `details.fields` and write nothing.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = adminListingUpdateSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await updateAdminListing(
      id,
      parsed.data,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    if (result.status === "invalid") return invalidFields(result.fields);
    invalidateListingsCache();
    return jsonOk({ listing: result.listing }, { cache: NO_STORE });
  } catch (error) {
    return internalError("PATCH /api/admin/listings/:id", error);
  }
}

/**
 * DELETE /api/admin/listings/:id - archives when bookings exist, otherwise
 * hard-deletes the listing (and its now-unreferenced image files).
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  try {
    const result = await archiveOrDeleteAdminListing(
      id,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    invalidateListingsCache();
    if (result.status === "archived") {
      return jsonOk(
        { action: "archived", listing: result.listing },
        { cache: NO_STORE },
      );
    }
    return jsonOk(
      {
        action: "deleted",
        id: result.id,
        title: result.title,
        slug: result.slug,
      },
      { cache: NO_STORE },
    );
  } catch (error) {
    return internalError("DELETE /api/admin/listings/:id", error);
  }
}
