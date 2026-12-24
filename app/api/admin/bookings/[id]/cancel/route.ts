import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { cancelAdminBooking } from "@/lib/admin/bookings";
import { actorFrom, internalError, readJsonBody } from "@/lib/admin/route-helpers";
import { adminBookingCancelSchema } from "@/lib/validation/admin-bookings";

const NO_STORE = "no-store";
type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/admin/bookings/:id/cancel - cancel with reason + optional refund. */
export async function POST(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = adminBookingCancelSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await cancelAdminBooking(
      id,
      parsed.data,
      actorFrom(guard.user, request),
    );
    if (!result.ok) {
      if (result.kind === "NOT_FOUND") {
        return apiError(404, "NOT_FOUND", "We couldn't find that booking.");
      }
      return apiError(409, "CONFLICT", result.message);
    }
    invalidateListingsCache();
    return jsonOk({ ...result.detail, refunded: result.refunded }, { cache: NO_STORE });
  } catch (error) {
    return internalError("POST /api/admin/bookings/:id/cancel", error);
  }
}
