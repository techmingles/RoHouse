import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { createManualBooking, listAdminBookings } from "@/lib/admin/bookings";
import { actorFrom, internalError, readJsonBody } from "@/lib/admin/route-helpers";
import {
  adminBookingParamsToObject,
  adminBookingQuerySchema,
  manualBookingSchema,
} from "@/lib/validation/admin-bookings";

const NO_STORE = "no-store";

/** GET /api/admin/bookings - filterable, sortable, paginated bookings table. */
export async function GET(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const parsed = adminBookingQuerySchema.safeParse(
    adminBookingParamsToObject(request.nextUrl.searchParams),
  );
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await listAdminBookings(parsed.data);
    return jsonOk(result, { cache: NO_STORE });
  } catch (error) {
    return internalError("GET /api/admin/bookings", error);
  }
}

/** POST /api/admin/bookings - manual booking (CONFIRMED + PAID, source MANUAL). */
export async function POST(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = manualBookingSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await createManualBooking(
      parsed.data,
      actorFrom(guard.user, request),
    );
    if (!result.ok) {
      if (result.kind === "NOT_FOUND") {
        return apiError(404, "NOT_FOUND", result.message);
      }
      if (result.kind === "CONFLICT") {
        return apiError(409, "CONFLICT", result.message);
      }
      return apiError(result.status, result.code, result.message, result.details);
    }
    invalidateListingsCache();
    return jsonOk({ booking: result.booking }, { status: 201, cache: NO_STORE });
  } catch (error) {
    return internalError("POST /api/admin/bookings", error);
  }
}
