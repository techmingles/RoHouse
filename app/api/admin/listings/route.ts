import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { createAdminListing, listAdminListings } from "@/lib/admin/listings";
import { actorFrom, internalError, readJsonBody } from "@/lib/admin/route-helpers";
import {
  adminListingCreateSchema,
  adminListingQuerySchema,
  adminQueryParamsToObject,
} from "@/lib/validation/admin";

const NO_STORE = "no-store";

/** GET /api/admin/listings - paginated admin table with status/q/city filters. */
export async function GET(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const parsed = adminListingQuerySchema.safeParse(
    adminQueryParamsToObject(request.nextUrl.searchParams),
  );
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await listAdminListings(parsed.data);
    return jsonOk(result, { cache: NO_STORE });
  } catch (error) {
    return internalError("GET /api/admin/listings", error);
  }
}

/** POST /api/admin/listings - create a DRAFT listing owned by the actor. */
export async function POST(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = adminListingCreateSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const listing = await createAdminListing(
      parsed.data,
      actorFrom(guard.user, request),
    );
    invalidateListingsCache();
    return jsonOk({ listing }, { status: 201, cache: NO_STORE });
  } catch (error) {
    return internalError("POST /api/admin/listings", error);
  }
}
