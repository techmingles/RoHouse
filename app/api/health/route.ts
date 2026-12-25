import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { isAssistantEnabled } from "@/lib/ai/provider";
import { prisma } from "@/lib/db";

const VERSION = "0.1.0";

/**
 * GET /api/health — liveness probe for the app, DB and assistant toggle.
 * `{ ok, db, assistant, version }`; HTTP 503 when the database is unreachable.
 */
export async function GET() {
  // Request-time only: never prerender a health probe at build time.
  await headers();

  let db = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = true;
  } catch {
    db = false;
  }

  const assistant = isAssistantEnabled();
  return NextResponse.json(
    { ok: db, db, assistant, version: VERSION },
    {
      status: db ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
