import { NextResponse } from "next/server";
import type { ZodError } from "zod";

/** Error codes from dev/04-api-spec.md + dev/02-architecture.md §9. */
export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "DATE_UNAVAILABLE"
  | "MIN_NIGHTS"
  | "MAX_GUESTS"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "CANCELLATION_NOT_ALLOWED"
  | "PAYMENT_FAILED"
  | "INVALID_SIGNATURE"
  | "RATE_LIMITED"
  | "ASSISTANT_UNAVAILABLE"
  | "INTERNAL";

/** Standard error envelope: `{ error: { code, message, details? } }`. */
export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>,
) {
  return NextResponse.json(
    { error: { code, message, ...(details ? { details } : {}) } },
    { status },
  );
}

/** 422 VALIDATION_ERROR with field paths in `details.fields`. */
export function validationError(error: ZodError) {
  return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
    fields: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  });
}

/** JSON response with optional cache headers. */
export function jsonOk<T>(body: T, init?: { status?: number; cache?: string }) {
  const headers: Record<string, string> = {};
  if (init?.cache) headers["Cache-Control"] = init.cache;
  return NextResponse.json(body, { status: init?.status ?? 200, headers });
}
