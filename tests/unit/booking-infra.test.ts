import { beforeEach, describe, expect, it } from "vitest";
import { clampGuests, formatGuestsLabel } from "@/lib/guests";
import {
  getIdempotentEntry,
  hashRequestBody,
  isValidIdempotencyKey,
  resetIdempotencyStore,
  saveIdempotentEntry,
} from "@/lib/idempotency";
import { checkRateLimit, getClientIp, resetRateLimits } from "@/lib/rate-limit";

describe("guests helpers", () => {
  it("clamps paying guests to maxGuests while keeping adults first", () => {
    expect(clampGuests({ adults: 6, children: 2, infants: 1 }, 4)).toEqual({
      adults: 4,
      children: 0,
      infants: 1,
    });
    expect(clampGuests({ adults: 1, children: 9, infants: 0 }, 4)).toEqual({
      adults: 1,
      children: 3,
      infants: 0,
    });
    expect(clampGuests({ adults: 2, children: 1, infants: 9 }, 4)).toEqual({
      adults: 2,
      children: 1,
      infants: 5,
    });
  });

  it("keeps at least one adult and handles non-numeric inputs", () => {
    expect(clampGuests({ adults: 0, children: 0, infants: -3 }, 4)).toEqual({
      adults: 1,
      children: 0,
      infants: 0,
    });
    expect(
      clampGuests({ adults: Number.NaN, children: Number.NaN, infants: Number.NaN }, 2),
    ).toEqual({ adults: 1, children: 0, infants: 0 });
    expect(clampGuests({ adults: 3, children: 3, infants: 0 }, 0)).toEqual({
      adults: 1,
      children: 0,
      infants: 0,
    });
  });

  it("formats the guest label including infants only when present", () => {
    expect(formatGuestsLabel({ adults: 2, children: 0, infants: 0 })).toBe("2 guests");
    expect(formatGuestsLabel({ adults: 1, children: 0, infants: 0 })).toBe("1 guest");
    expect(formatGuestsLabel({ adults: 2, children: 1, infants: 1 })).toBe(
      "3 guests · 1 infant",
    );
    expect(formatGuestsLabel({ adults: 2, children: 0, infants: 2 })).toBe(
      "2 guests · 2 infants",
    );
  });
});

describe("rate limiter (in-memory sliding window)", () => {
  beforeEach(() => resetRateLimits());

  it("allows up to the limit then blocks with retryAfterSeconds", () => {
    const opts = { limit: 3, windowMs: 60_000, now: 1_000 };
    expect(checkRateLimit("k", opts).allowed).toBe(true);
    expect(checkRateLimit("k", opts).allowed).toBe(true);
    const third = checkRateLimit("k", { ...opts, now: 2_000 });
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);

    const blocked = checkRateLimit("k", { ...opts, now: 3_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(58);
  });

  it("resets after the window passes and tracks separate keys independently", () => {
    const opts = { limit: 1, windowMs: 10_000, now: 0 };
    expect(checkRateLimit("a", opts).allowed).toBe(true);
    expect(checkRateLimit("a", { ...opts, now: 5_000 }).allowed).toBe(false);
    expect(checkRateLimit("a", { ...opts, now: 10_001 }).allowed).toBe(true);
    expect(checkRateLimit("b", { ...opts, now: 1_000 }).allowed).toBe(true);
  });

  it("reads the client IP from x-forwarded-for, x-real-ip or falls back", () => {
    const forward = new Request("http://localhost/", {
      headers: { "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" },
    });
    expect(getClientIp(forward)).toBe("203.0.113.9");
    const real = new Request("http://localhost/", {
      headers: { "x-real-ip": "198.51.100.4" },
    });
    expect(getClientIp(real)).toBe("198.51.100.4");
    expect(getClientIp(new Request("http://localhost/"))).toBe("127.0.0.1");
  });
});

describe("idempotency store", () => {
  beforeEach(() => resetIdempotencyStore());

  it("validates key length bounds", () => {
    expect(isValidIdempotencyKey("12345678")).toBe(true);
    expect(isValidIdempotencyKey("1234567")).toBe(false);
    expect(isValidIdempotencyKey(null)).toBe(false);
    expect(isValidIdempotencyKey("x".repeat(201))).toBe(false);
  });

  it("stores and replays entries per scope until they expire", () => {
    const requestHash = hashRequestBody({ listingId: "l1", adults: 2 });
    saveIdempotentEntry(
      "bookings",
      "key-12345",
      { requestHash, status: 201, body: { bookingReference: "RH-AB12CD" } },
      1_000,
    );
    const hit = getIdempotentEntry("bookings", "key-12345", 2_000);
    expect(hit).toMatchObject({ requestHash, status: 201 });
    expect(getIdempotentEntry("other-scope", "key-12345", 2_000)).toBeNull();
    expect(getIdempotentEntry("bookings", "key-12345", 1_000 + 20 * 60_000)).toBeNull();
  });

  it("hashes request bodies deterministically", () => {
    expect(hashRequestBody({ a: 1 })).toBe(hashRequestBody({ a: 1 }));
    expect(hashRequestBody({ a: 1 })).not.toBe(hashRequestBody({ a: 2 }));
    expect(hashRequestBody(undefined)).toBe(hashRequestBody(null));
  });
});
