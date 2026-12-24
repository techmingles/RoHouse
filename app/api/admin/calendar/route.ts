import type { NextRequest } from "next/server";
import { jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { getAdminCalendar } from "@/lib/admin/calendar";
import { internalError, invalidFields } from "@/lib/admin/route-helpers";
import {
  adminCalendarQuerySchema,
  resolveCalendarRange,
} from "@/lib/validation/admin-bookings";

const NO_STORE = "no-store";

/** GET /api/admin/calendar?from=&to=&listingId= - listing × day availability grid. */
export async function GET(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const params = request.nextUrl.searchParams;
  const raw: Record<string, string> = {};
  for (const key of ["from", "to", "listingId"]) {
    const value = params.get(key);
    if (value !== null && value.trim() !== "") raw[key] = value.trim();
  }

  const parsed = adminCalendarQuerySchema.safeParse(raw);
  if (!parsed.success) return validationError(parsed.error);

  const range = resolveCalendarRange(parsed.data);
  if (!range.ok) return invalidFields(range.fields);

  try {
    const calendar = await getAdminCalendar(range.value);
    return jsonOk(calendar, { cache: NO_STORE });
  } catch (error) {
    return internalError("GET /api/admin/calendar", error);
  }
}
