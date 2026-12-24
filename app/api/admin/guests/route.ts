import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { listAdminGuests } from "@/lib/admin/guests";
import { internalError } from "@/lib/admin/route-helpers";
import {
  adminGuestParamsToObject,
  adminGuestQuerySchema,
} from "@/lib/validation/admin-bookings";

/** GET /api/admin/guests?q=&page= - guests aggregated from bookings. */
export async function GET(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const parsed = adminGuestQuerySchema.safeParse(
    adminGuestParamsToObject(request.nextUrl.searchParams),
  );
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await listAdminGuests(parsed.data);
    return jsonOk(result, { cache: "no-store" });
  } catch (error) {
    return internalError("GET /api/admin/guests", error);
  }
}
