import type { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { getClientIp } from "@/lib/rate-limit";

/** Shared helpers for `/api/admin/*` route handlers. */

export type FieldError = { path: string; message: string };

export type JsonBodyResult =
  { ok: true; body: unknown } | { ok: false; response: NextResponse };

/** Parse a JSON request body; malformed JSON becomes a 422 VALIDATION_ERROR. */
export async function readJsonBody(request: Request): Promise<JsonBodyResult> {
  try {
    const body: unknown = await request.json();
    return { ok: true, body };
  } catch {
    return {
      ok: false,
      response: invalidFields([
        { path: "", message: "Request body must be valid JSON." },
      ]),
    };
  }
}

export function invalidFields(fields: FieldError[]): NextResponse {
  return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
    fields,
  });
}

export function listingNotFound(): NextResponse {
  return apiError(404, "NOT_FOUND", "We couldn't find that listing.");
}

export function internalError(scope: string, error: unknown): NextResponse {
  console.error(`${scope} failed`, error);
  return apiError(
    500,
    "INTERNAL",
    "Something went wrong on our side. Please try again.",
  );
}

/** Actor shape expected by the admin services (audit actor + IP). */
export function actorFrom(
  user: { id: string },
  request: Request,
): { id: string; ip: string } {
  return { id: user.id, ip: getClientIp(request) };
}
