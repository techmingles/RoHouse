import type { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { internalError } from "@/lib/admin/route-helpers";
import { getAdminStats } from "@/lib/admin/stats";
import { parseAdminRange } from "@/lib/admin/stats-calc";

/** GET /api/admin/stats?range=7d|30d|90d|12m - dashboard KPIs + 12-month series. */
export async function GET(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const range = parseAdminRange(request.nextUrl.searchParams.get("range"));
  try {
    const stats = await getAdminStats(range);
    return jsonOk(stats, { cache: "no-store" });
  } catch (error) {
    return internalError("GET /api/admin/stats", error);
  }
}
