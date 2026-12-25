import type { NextRequest } from "next/server";
import { internalError } from "@/lib/admin/route-helpers";
import { jsonOk } from "@/lib/api";
import { listAssistantConversations } from "@/lib/ai/conversation";
import { requireRole } from "@/lib/auth-guard";

/**
 * GET /api/admin/assistant/conversations?q=&limit= — ADMIN-only QA view of
 * recent assistant conversations. Content and tool args are redacted at read.
 */
export async function GET(request: NextRequest) {
  const guard = await requireRole(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const params = request.nextUrl.searchParams;
  const q = params.get("q") ?? "";
  const rawLimit = params.get("limit");
  const limit =
    rawLimit && /^\d+$/.test(rawLimit) ? Number.parseInt(rawLimit, 10) : undefined;

  try {
    const result = await listAssistantConversations({ q, limit });
    return jsonOk(result, { cache: "no-store" });
  } catch (error) {
    return internalError("GET /api/admin/assistant/conversations", error);
  }
}
