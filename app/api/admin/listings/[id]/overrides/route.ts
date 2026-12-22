import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { addPriceOverride } from "@/lib/admin/listings";
import {
  actorFrom,
  internalError,
  invalidFields,
  listingNotFound,
  readJsonBody,
} from "@/lib/admin/route-helpers";
import { priceOverrideSchema } from "@/lib/validation/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/listings/:id/overrides - seasonal nightly price row.
 * Ranges that overlap an existing override are rejected with 422.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = priceOverrideSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await addPriceOverride(
      id,
      parsed.data,
      actorFrom(guard.user, request),
    );
    if (result.status === "not_found") return listingNotFound();
    if (result.status === "invalid") return invalidFields(result.fields);
    invalidateListingsCache();
    return jsonOk(
      { override: result.override, listing: result.listing },
      { status: 201, cache: "no-store" },
    );
  } catch (error) {
    return internalError("POST /api/admin/listings/:id/overrides", error);
  }
}
