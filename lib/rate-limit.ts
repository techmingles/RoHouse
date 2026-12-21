/**
 * Lightweight in-memory sliding-window rate limiter (dev + single instance).
 * Swap for Upstash/Redis in production; the call sites stay the same.
 */

type Bucket = number[];

const globalForRateLimit = globalThis as unknown as {
  rateLimitBuckets?: Map<string, Bucket>;
};

const buckets: Map<string, Bucket> =
  globalForRateLimit.rateLimitBuckets ?? new Map<string, Bucket>();
globalForRateLimit.rateLimitBuckets = buckets;

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
};

export function checkRateLimit(
  key: string,
  options: { limit: number; windowMs: number; now?: number },
): RateLimitResult {
  const now = options.now ?? Date.now();
  const windowStart = now - options.windowMs;
  const existing = buckets.get(key) ?? [];
  const recent = existing.filter((timestamp) => timestamp > windowStart);

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterMs = Math.max(0, oldest + options.windowMs - now);
    buckets.set(key, recent);
    return {
      allowed: false,
      limit: options.limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      resetAt: oldest + options.windowMs,
    };
  }

  recent.push(now);
  buckets.set(key, recent);

  // Opportunistic pruning so the map never grows unbounded.
  if (buckets.size > 5_000) {
    for (const [bucketKey, timestamps] of buckets) {
      if (!timestamps.some((timestamp) => timestamp > windowStart)) {
        buckets.delete(bucketKey);
      }
    }
  }

  return {
    allowed: true,
    limit: options.limit,
    remaining: Math.max(0, options.limit - recent.length),
    retryAfterSeconds: 0,
    resetAt: now + options.windowMs,
  };
}

/** Test helper — clears all rate-limit buckets. */
export function resetRateLimits(): void {
  buckets.clear();
}

/** Best-effort client IP from proxy headers (falls back to a shared local bucket). */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = request.headers.get("x-real-ip")?.trim();
  return real || "127.0.0.1";
}
