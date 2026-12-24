/**
 * Tiny client-side helper for calling `/api/admin/*` routes from admin
 * components. Parses the standard `{ error: { code, message, details } }`
 * envelope returned by the route helpers.
 */

export type ApiFieldError = { path: string; message: string };

export type ApiFailure = {
  status: number;
  code: string | undefined;
  message: string;
  fields: ApiFieldError[];
  /** Raw `error.details` object (e.g. `alternatives`, `booking`, `block`). */
  details: Record<string, unknown>;
};

const FALLBACK_MESSAGE = "Something went wrong. Please try again.";

function isFieldError(value: unknown): value is ApiFieldError {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.path === "string" && typeof record.message === "string";
}

/** Read an error envelope from a non-OK fetch response (never throws). */
export async function readApiFailure(response: Response): Promise<ApiFailure> {
  let message = FALLBACK_MESSAGE;
  let code: string | undefined;
  let fields: ApiFieldError[] = [];
  let details: Record<string, unknown> = {};
  try {
    const body = (await response.json()) as {
      error?: {
        code?: unknown;
        message?: unknown;
        details?: { fields?: unknown } & Record<string, unknown>;
      };
    };
    const error = body?.error;
    if (typeof error?.message === "string" && error.message.trim() !== "") {
      message = error.message;
    }
    if (typeof error?.code === "string") code = error.code;
    if (
      error?.details &&
      typeof error.details === "object" &&
      !Array.isArray(error.details)
    ) {
      details = error.details;
    }
    const rawFields = details.fields;
    if (Array.isArray(rawFields)) {
      fields = rawFields.filter(isFieldError);
    }
  } catch {
    // Non-JSON response (e.g. a proxy error page) - keep the fallback copy.
  }
  return { status: response.status, code, message, fields, details };
}

/** `details.fields` -> `{ [path]: message }` (first message wins). */
export function fieldErrorsToMap(
  fields: readonly ApiFieldError[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    if (!(field.path in errors)) errors[field.path] = field.message;
  }
  return errors;
}

/** Thrown by `adminFetch` when the API returns a non-OK response. */
export class AdminApiError extends Error {
  readonly failure: ApiFailure;

  constructor(failure: ApiFailure) {
    super(failure.message);
    this.name = "AdminApiError";
    this.failure = failure;
  }

  get fields(): ApiFieldError[] {
    return this.failure.fields;
  }

  get status(): number {
    return this.failure.status;
  }

  get details(): Record<string, unknown> {
    return this.failure.details;
  }
}

/**
 * Fetch JSON from an admin endpoint, throwing `AdminApiError` on failure.
 * `body` is serialized as JSON unless it is a `FormData` instance.
 */
export async function adminFetch<T>(
  input: string,
  init: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const { method = "GET", body, signal } = init;
  const headers: Record<string, string> = { Accept: "application/json" };
  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    requestBody = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(input, {
      method,
      headers,
      body: requestBody,
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new AdminApiError({
      status: 0,
      code: "NETWORK",
      message: "We couldn't reach the server. Check your connection and try again.",
      fields: [],
      details: {},
    });
  }

  if (!response.ok) {
    throw new AdminApiError(await readApiFailure(response));
  }
  return (await response.json()) as T;
}
