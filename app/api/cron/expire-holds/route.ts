import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { expireStaleHolds } from "@/lib/booking-service";

function cronSecret(): string | null {
  const value = process.env.CRON_SECRET?.trim();
  if (!value || value.includes("replace-with")) return null;
  return value;
}

/**
 * GET /api/cron/expire-holds — cron entry point to release expired PENDING
 * holds. Requires `Authorization: Bearer <CRON_SECRET>` (or `x-cron-secret`).
 * Expiry also runs lazily on availability/quote/booking/lookup reads.
 */
export async function GET(request: Request) {
  const secret = cronSecret();
  if (!secret) {
    return apiError(503, "INTERNAL", "Cron secret is not configured.");
  }
  const auth = request.headers.get("authorization");
  const headerSecret = request.headers.get("x-cron-secret");
  if (auth !== `Bearer ${secret}` && headerSecret !== secret) {
    return apiError(401, "UNAUTHORIZED", "Missing or invalid cron credentials.");
  }

  try {
    const now = new Date();
    const released = await expireStaleHolds(now);
    return NextResponse.json(
      { ok: true, released, at: now.toISOString() },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/cron/expire-holds failed", error);
    return apiError(500, "INTERNAL", "Could not expire holds right now.");
  }
}
