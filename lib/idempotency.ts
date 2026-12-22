import { createHash } from "node:crypto";

/**
 * In-memory idempotency store for POST /api/bookings (`Idempotency-Key`).
 * Single-instance dev/demo: replays return the cached 201 response for 20
 * minutes. Swap for Redis/DB in production; call sites stay the same.
 */

export type IdempotentEntry = {
  requestHash: string;
  status: number;
  body: unknown;
  expiresAt: number;
};

const globalForIdempotency = globalThis as unknown as {
  idempotencyEntries?: Map<string, IdempotentEntry>;
};

const entries: Map<string, IdempotentEntry> =
  globalForIdempotency.idempotencyEntries ?? new Map<string, IdempotentEntry>();
globalForIdempotency.idempotencyEntries = entries;

const TTL_MS = 20 * 60_000;

function prune(now: number): void {
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(key);
  }
}

export function isValidIdempotencyKey(value: string | null): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length >= 8 && trimmed.length <= 200;
}

export function hashRequestBody(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value ?? null))
    .digest("hex");
}

export function getIdempotentEntry(
  scope: string,
  key: string,
  now: number = Date.now(),
): IdempotentEntry | null {
  const entry = entries.get(`${scope}:${key}`);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    entries.delete(`${scope}:${key}`);
    return null;
  }
  return entry;
}

export function saveIdempotentEntry(
  scope: string,
  key: string,
  entry: { requestHash: string; status: number; body: unknown },
  now: number = Date.now(),
): void {
  if (entries.size > 1_000) prune(now);
  entries.set(`${scope}:${key}`, { ...entry, expiresAt: now + TTL_MS });
}

/** Test helper. */
export function resetIdempotencyStore(): void {
  entries.clear();
}
