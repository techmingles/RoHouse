import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { getSettingsPageData, updateAdminSettings } from "@/lib/admin/settings";
import { actorFrom, internalError, readJsonBody } from "@/lib/admin/route-helpers";
import { settingsUpdateSchema } from "@/lib/validation/admin-settings";

const NO_STORE = "no-store";

/** GET /api/admin/settings - own profile + workspace settings + edit role. */
export async function GET() {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  try {
    const data = await getSettingsPageData(guard.user.id);
    if (!data) {
      return apiError(404, "NOT_FOUND", "We couldn't find your account.");
    }
    return jsonOk(data, { cache: NO_STORE });
  } catch (error) {
    return internalError("GET /api/admin/settings", error);
  }
}

/**
 * PATCH /api/admin/settings - profile for ADMIN + MANAGER; workspace fees,
 * GST, GSTIN, default policy + notification email for ADMIN only (403).
 */
export async function PATCH(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = settingsUpdateSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await updateAdminSettings(
      actorFrom(guard.user, request),
      parsed.data,
    );
    if (!result.ok) {
      if (result.kind === "NOT_FOUND") {
        return apiError(404, "NOT_FOUND", "We couldn't find your account.");
      }
      return apiError(403, "FORBIDDEN", result.message);
    }
    if (result.workspaceChanged) invalidateListingsCache();
    return jsonOk(
      {
        profile: result.profile,
        settings: result.settings,
        canEditWorkspace: result.profile.role === "ADMIN",
      },
      { cache: NO_STORE },
    );
  } catch (error) {
    return internalError("PATCH /api/admin/settings", error);
  }
}
