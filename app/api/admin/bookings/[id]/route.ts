import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { getAdminBooking, updateAdminBooking } from "@/lib/admin/bookings";
import { actorFrom, internalError, readJsonBody } from "@/lib/admin/route-helpers";
import { adminBookingUpdateSchema } from "@/lib/validation/admin-bookings";

const NO_STORE = "no-store";
type RouteContext = { params: Promise<{ id: string }> };

function bookingNotFound() {
  return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
}

/** GET /api/admin/bookings/:id - full detail + timeline. */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  try {
    const result = await getAdminBooking(id);
    if (!result) return bookingNotFound();
    return jsonOk(result, { cache: NO_STORE });
  } catch (error) {
    return internalError("GET /api/admin/bookings/:id", error);
  }
}

/**
 * PATCH /api/admin/bookings/:id - `{ notes }`, `{ status }` (CONFIRMED from
 * PENDING, COMPLETED from CONFIRMED) or `{ checkIn, checkOut }` (re-validated
 * against availability and re-priced).
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = adminBookingUpdateSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await updateAdminBooking(
      id,
      parsed.data,
      actorFrom(guard.user, request),
    );
    if (!result.ok) {
      if (result.kind === "NOT_FOUND") return bookingNotFound();
      if (result.kind === "CONFLICT") {
        return apiError(409, "CONFLICT", result.message);
      }
      return apiError(result.status, result.code, result.message, result.details);
    }
    invalidateListingsCache();
    return jsonOk(result.detail, { cache: NO_STORE });
  } catch (error) {
    return internalError("PATCH /api/admin/bookings/:id", error);
  }
}
