import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { createListingBlock } from "@/lib/admin/calendar";
import {
  actorFrom,
  internalError,
  listingNotFound,
  readJsonBody,
} from "@/lib/admin/route-helpers";
import { placeBlockSchema } from "@/lib/validation/admin-bookings";

const NO_STORE = "no-store";
type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/admin/listings/:id/blocks - block a date range (409 if it overlaps). */
export async function POST(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = placeBlockSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await createListingBlock(
      id,
      parsed.data,
      actorFrom(guard.user, request),
    );
    if (result.kind === "NOT_FOUND") return listingNotFound();
    if (result.kind === "CONFLICT") {
      return apiError(409, "CONFLICT", result.message, result.details);
    }
    invalidateListingsCache();
    return jsonOk({ block: result.block }, { status: 201, cache: NO_STORE });
  } catch (error) {
    return internalError("POST /api/admin/listings/:id/blocks", error);
  }
}
