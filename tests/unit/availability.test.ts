import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  getUnavailableDates,
  getUnavailableDayMap,
  isAvailable,
  isBookingActive,
  overlaps,
  toIsoDate,
  todayInIST,
  type AvailabilityBlock,
  type AvailabilityBooking,
  type AvailabilityListing,
} from "@/lib/availability";

/** 2026-06-10 11:30 IST → "today" is 2026-06-10. */
const NOW = new Date("2026-06-10T06:00:00.000Z");

const LISTING: AvailabilityListing = {
  minNights: 2,
  maxNights: 30,
  advanceNoticeDays: 1,
  maxGuests: 4,
};

/** Request: 12–17 Jun 2026 (5 nights), well inside the notice window. */
const REQUEST = { checkIn: "2026-06-12", checkOut: "2026-06-17" };

function booking(
  checkIn: string,
  checkOut: string,
  overrides: Partial<AvailabilityBooking> = {},
): AvailabilityBooking {
  return { checkIn, checkOut, status: "CONFIRMED", ...overrides };
}

function block(startDate: string | Date, endDate: string | Date): AvailabilityBlock {
  return { startDate, endDate };
}

function check(
  overrides: {
    listing?: Partial<AvailabilityListing>;
    bookings?: AvailabilityBooking[];
    blocks?: AvailabilityBlock[];
    range?: { checkIn: string; checkOut: string };
    guests?: number;
    now?: Date;
  } = {},
) {
  return isAvailable(
    { ...LISTING, ...overrides.listing },
    overrides.bookings ?? [],
    overrides.blocks ?? [],
    overrides.range ?? REQUEST,
    {
      now: overrides.now ?? NOW,
      ...(overrides.guests !== undefined ? { guests: overrides.guests } : {}),
    },
  );
}

describe("isAvailable — availability cases (dev/07 table)", () => {
  it("1. no bookings or blocks → available", () => {
    const result = check({ guests: 2 });
    expect(result).toEqual({ ok: true });
    expect(result.reason).toBeUndefined();
  });

  it("2. booking exactly adjacent → available (checkout day is free)", () => {
    // Existing [12, 15) then request [15, 18): existing checkout day = new check-in.
    expect(
      check({
        bookings: [booking("2026-06-12", "2026-06-15")],
        range: { checkIn: "2026-06-15", checkOut: "2026-06-18" },
      }),
    ).toEqual({ ok: true });
    // Request [12, 15) then existing [15, 18).
    expect(
      check({
        bookings: [booking("2026-06-15", "2026-06-18")],
        range: { checkIn: "2026-06-12", checkOut: "2026-06-15" },
      }),
    ).toEqual({ ok: true });
  });

  it("3. booking overlapping a single night → unavailable BOOKED", () => {
    // Existing [16, 18) overlaps request [12, 17) on the night of the 16th only.
    const result = check({ bookings: [booking("2026-06-16", "2026-06-18")] });
    expect(result).toEqual({ ok: false, reason: "BOOKED" });
  });

  it("4. booking fully contains the request → BOOKED", () => {
    expect(check({ bookings: [booking("2026-06-10", "2026-06-20")] })).toEqual({
      ok: false,
      reason: "BOOKED",
    });
  });

  it("5. request fully contains a booking → BOOKED", () => {
    expect(check({ bookings: [booking("2026-06-13", "2026-06-14")] })).toEqual({
      ok: false,
      reason: "BOOKED",
    });
  });

  it("6. cancelled (and completed) bookings never hold dates → available", () => {
    expect(
      check({
        bookings: [
          booking("2026-06-12", "2026-06-17", { status: "CANCELLED" }),
          booking("2026-06-12", "2026-06-17", { status: "COMPLETED" }),
        ],
      }),
    ).toEqual({ ok: true });
  });

  it("7. non-expired PENDING hold in range → BOOKED", () => {
    const expiresAt = new Date(NOW.getTime() + 10 * 60_000);
    expect(
      check({
        bookings: [
          booking("2026-06-12", "2026-06-17", { status: "PENDING", expiresAt }),
        ],
      }),
    ).toEqual({ ok: false, reason: "BOOKED" });

    // A PENDING hold without an expiry is treated as active.
    expect(
      check({
        bookings: [
          booking("2026-06-12", "2026-06-17", {
            status: "PENDING",
            expiresAt: null,
          }),
        ],
      }),
    ).toEqual({ ok: false, reason: "BOOKED" });
  });

  it("8. expired PENDING hold (expires_at < now) → available", () => {
    const expired = new Date(NOW.getTime() - 1_000);
    expect(
      check({
        bookings: [
          booking("2026-06-12", "2026-06-17", {
            status: "PENDING",
            expiresAt: expired,
          }),
        ],
      }),
    ).toEqual({ ok: true });

    // Exactly at expiry counts as expired (hold was valid until `expires_at`).
    expect(
      check({
        bookings: [
          booking("2026-06-12", "2026-06-17", {
            status: "PENDING",
            expiresAt: new Date(NOW.getTime()),
          }),
        ],
      }),
    ).toEqual({ ok: true });
  });

  it("9. block overlapping the range → BLOCKED", () => {
    expect(check({ blocks: [block("2026-06-14", "2026-06-16")] })).toEqual({
      ok: false,
      reason: "BLOCKED",
    });

    // Prisma returns @db.Date columns as UTC-midnight Date objects.
    expect(
      check({
        blocks: [
          block(
            new Date("2026-06-16T00:00:00.000Z"),
            new Date("2026-06-18T00:00:00.000Z"),
          ),
        ],
      }),
    ).toEqual({ ok: false, reason: "BLOCKED" });

    // A block that merely touches the checkout boundary does not overlap.
    expect(check({ blocks: [block("2026-06-17", "2026-06-19")] })).toEqual({
      ok: true,
    });
  });

  it("10. fewer nights than minNights → MIN_NIGHTS", () => {
    expect(
      check({
        listing: { minNights: 3 },
        range: { checkIn: "2026-06-12", checkOut: "2026-06-14" },
      }),
    ).toEqual({ ok: false, reason: "MIN_NIGHTS" });
    expect(
      check({
        listing: { minNights: 3 },
        range: { checkIn: "2026-06-12", checkOut: "2026-06-13" },
      }),
    ).toEqual({ ok: false, reason: "MIN_NIGHTS" });
  });

  it("11. more nights than maxNights → MAX_NIGHTS", () => {
    expect(
      check({
        listing: { maxNights: 4 },
      }),
    ).toEqual({ ok: false, reason: "MAX_NIGHTS" });
    expect(
      check({
        listing: { maxNights: 5 },
      }),
    ).toEqual({ ok: true });
  });

  it("12. check-in earlier than today + advanceNoticeDays → TOO_SOON", () => {
    expect(check({ range: { checkIn: "2026-06-10", checkOut: "2026-06-14" } })).toEqual(
      { ok: false, reason: "TOO_SOON" },
    );
    expect(check({ range: { checkIn: "2026-06-09", checkOut: "2026-06-14" } })).toEqual(
      { ok: false, reason: "TOO_SOON" },
    );
    // Earliest allowed = today + 1 = 2026-06-11.
    expect(check({ range: { checkIn: "2026-06-11", checkOut: "2026-06-14" } })).toEqual(
      { ok: true },
    );
    // Zero advance notice allows same-day check-in.
    expect(
      check({
        listing: { advanceNoticeDays: 0 },
        range: { checkIn: "2026-06-10", checkOut: "2026-06-13" },
      }),
    ).toEqual({ ok: true });
  });

  it("12b. 'today' is computed in IST, not UTC", () => {
    // 2026-06-10T19:00Z = 2026-06-11 00:30 IST → today is the 11th.
    const lateUtc = new Date("2026-06-10T19:00:00.000Z");
    expect(todayInIST(lateUtc)).toBe("2026-06-11");
    // With 1-day notice the earliest check-in is the 12th.
    expect(
      check({
        now: lateUtc,
        range: { checkIn: "2026-06-11", checkOut: "2026-06-14" },
      }),
    ).toEqual({ ok: false, reason: "TOO_SOON" });
    // 2026-06-10T18:00Z = 2026-06-10 23:30 IST → today is still the 10th.
    expect(todayInIST(new Date("2026-06-10T18:00:00.000Z"))).toBe("2026-06-10");
  });

  it("13. check-out on or before check-in → INVALID_RANGE", () => {
    expect(check({ range: { checkIn: "2026-06-12", checkOut: "2026-06-12" } })).toEqual(
      { ok: false, reason: "INVALID_RANGE" },
    );
    expect(check({ range: { checkIn: "2026-06-17", checkOut: "2026-06-12" } })).toEqual(
      { ok: false, reason: "INVALID_RANGE" },
    );
    expect(check({ range: { checkIn: "2026-02-30", checkOut: "2026-03-05" } })).toEqual(
      { ok: false, reason: "INVALID_RANGE" },
    );
    expect(check({ range: { checkIn: "12/06/2026", checkOut: "2026-06-17" } })).toEqual(
      { ok: false, reason: "INVALID_RANGE" },
    );
  });

  it("14. more guests than maxGuests → MAX_GUESTS", () => {
    expect(check({ guests: 5 })).toEqual({ ok: false, reason: "MAX_GUESTS" });
    expect(check({ guests: 4 })).toEqual({ ok: true });
    expect(check({ guests: Number.NaN })).toEqual({
      ok: false,
      reason: "MAX_GUESTS",
    });
  });

  it("15. night count is correct across month and DST boundaries (date-only math)", () => {
    // 2026-06-28 → 2026-07-02 (crosses a month boundary, 4 nights).
    expect(check({ range: { checkIn: "2026-06-28", checkOut: "2026-07-02" } })).toEqual(
      { ok: true },
    );
    // 2026-10-30 → 2026-11-03 (US DST ends 2026-11-01; EU ends 2026-10-25) → 4 nights.
    expect(check({ range: { checkIn: "2026-10-30", checkOut: "2026-11-03" } })).toEqual(
      { ok: true },
    );
    // 2026-12-30 → 2027-01-03 crosses a year boundary (4 nights) with min 2 / max 30.
    expect(check({ range: { checkIn: "2026-12-30", checkOut: "2027-01-03" } })).toEqual(
      { ok: true },
    );
    // 31 nights across Jan/Feb exceeds maxNights 30.
    expect(check({ range: { checkIn: "2027-01-01", checkOut: "2027-02-01" } })).toEqual(
      { ok: false, reason: "MAX_NIGHTS" },
    );
  });

  it("16. getUnavailableDates marks each blocked-out night, never the checkout day", () => {
    const bookings: AvailabilityBooking[] = [
      booking("2026-06-12", "2026-06-15"), // nights 12, 13, 14
      booking("2026-06-16", "2026-06-18", { status: "CANCELLED" }), // ignored
      booking("2026-06-13", "2026-06-14", {
        status: "PENDING",
        expiresAt: new Date(NOW.getTime() - 5 * 60_000), // expired → ignored
      }),
      booking("2026-06-24", "2026-06-26"), // clipped by `to`: only 24
    ];
    const blocks: AvailabilityBlock[] = [
      block("2026-06-20", "2026-06-22"), // nights 20, 21
      block("2026-06-09", "2026-06-12"), // clipped by `from`: only 11
      block("2026-06-12", "2026-06-13"), // overlaps a booking → stays BOOKED
    ];

    const dates = getUnavailableDates(bookings, blocks, "2026-06-11", "2026-06-25", {
      now: NOW,
    });
    expect(dates).toEqual([
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
      "2026-06-14",
      "2026-06-20",
      "2026-06-21",
      "2026-06-24",
    ]);
    // Checkout day of the first booking (15th) and of the last (26th) are free.
    expect(dates).not.toContain("2026-06-15");
    expect(dates).not.toContain("2026-06-26");

    const dayMap = getUnavailableDayMap(bookings, blocks, "2026-06-11", "2026-06-25", {
      now: NOW,
    });
    expect(dayMap.get("2026-06-12")).toBe("BOOKED"); // booking wins over block
    expect(dayMap.get("2026-06-20")).toBe("BLOCKED");
    expect(dayMap.get("2026-06-15")).toBeUndefined();
    expect(dayMap.size).toBe(dates.length);
  });
});

describe("overlaps (half-open ranges)", () => {
  it("returns true for partial, contained and identical overlaps", () => {
    expect(
      overlaps(
        { checkIn: "2026-06-12", checkOut: "2026-06-17" },
        { checkIn: "2026-06-16", checkOut: "2026-06-18" },
      ),
    ).toBe(true);
    expect(
      overlaps(
        { checkIn: "2026-06-12", checkOut: "2026-06-17" },
        { checkIn: "2026-06-10", checkOut: "2026-06-20" },
      ),
    ).toBe(true);
    expect(
      overlaps(
        { checkIn: "2026-06-12", checkOut: "2026-06-17" },
        { checkIn: "2026-06-13", checkOut: "2026-06-14" },
      ),
    ).toBe(true);
    expect(
      overlaps(
        { checkIn: "2026-06-12", checkOut: "2026-06-17" },
        { checkIn: "2026-06-12", checkOut: "2026-06-17" },
      ),
    ).toBe(true);
  });

  it("returns false for adjacent or disjoint ranges", () => {
    expect(
      overlaps(
        { checkIn: "2026-06-10", checkOut: "2026-06-14" },
        { checkIn: "2026-06-14", checkOut: "2026-06-17" },
      ),
    ).toBe(false);
    expect(
      overlaps(
        { checkIn: "2026-06-14", checkOut: "2026-06-17" },
        { checkIn: "2026-06-10", checkOut: "2026-06-14" },
      ),
    ).toBe(false);
    expect(
      overlaps(
        { checkIn: "2026-06-12", checkOut: "2026-06-17" },
        { checkIn: "2026-06-20", checkOut: "2026-06-25" },
      ),
    ).toBe(false);
  });

  it("returns false when either range has an invalid date", () => {
    const valid = { checkIn: "2026-06-12", checkOut: "2026-06-17" };
    expect(overlaps({ checkIn: "bad", checkOut: "2026-06-17" }, valid)).toBe(false);
    expect(overlaps({ checkIn: "2026-06-12", checkOut: "2026-02-30" }, valid)).toBe(
      false,
    );
    expect(overlaps(valid, { checkIn: "", checkOut: "2026-06-17" })).toBe(false);
    expect(overlaps(valid, { checkIn: "2026-06-12", checkOut: "nope" })).toBe(false);
  });
});

describe("date helpers", () => {
  it("toIsoDate handles strings, UTC Dates and invalid Dates", () => {
    expect(toIsoDate("2026-06-12")).toBe("2026-06-12");
    expect(toIsoDate("2026-06-12T00:00:00.000Z")).toBe("2026-06-12");
    expect(toIsoDate(new Date("2026-06-12T00:00:00.000Z"))).toBe("2026-06-12");
    expect(toIsoDate(new Date("invalid"))).toBe("");
  });

  it("addDaysIso handles month, year and leap boundaries", () => {
    expect(addDaysIso("2026-06-28", 4)).toBe("2026-07-02");
    expect(addDaysIso("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysIso("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysIso("2026-06-12", -12)).toBe("2026-05-31");
    expect(addDaysIso("2026-06-12", 0)).toBe("2026-06-12");
    expect(addDaysIso("2026-02-30", 1)).toBe("");
    expect(addDaysIso("bad", 1)).toBe("");
    expect(addDaysIso("2026-06-12", Number.NaN)).toBe("");
  });

  it("isBookingActive classifies every status and expiry shape", () => {
    expect(isBookingActive(booking("2026-06-12", "2026-06-17"), NOW)).toBe(true);
    expect(
      isBookingActive(booking("2026-06-12", "2026-06-17", { status: "PENDING" }), NOW),
    ).toBe(true);
    expect(
      isBookingActive(
        booking("2026-06-12", "2026-06-17", {
          status: "PENDING",
          expiresAt: new Date(NOW.getTime() + 60_000),
        }),
        NOW,
      ),
    ).toBe(true);
    expect(
      isBookingActive(
        booking("2026-06-12", "2026-06-17", {
          status: "PENDING",
          expiresAt: new Date(NOW.getTime() + 60_000).toISOString(),
        }),
        NOW,
      ),
    ).toBe(true);
    expect(
      isBookingActive(
        booking("2026-06-12", "2026-06-17", {
          status: "PENDING",
          expiresAt: new Date(NOW.getTime() - 60_000),
        }),
        NOW,
      ),
    ).toBe(false);
    expect(
      isBookingActive(
        booking("2026-06-12", "2026-06-17", {
          status: "PENDING",
          expiresAt: "not-a-date",
        }),
        NOW,
      ),
    ).toBe(true);
    expect(
      isBookingActive(
        booking("2026-06-12", "2026-06-17", { status: "CANCELLED" }),
        NOW,
      ),
    ).toBe(false);
    expect(
      isBookingActive(
        booking("2026-06-12", "2026-06-17", { status: "COMPLETED" }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe("default options (no explicit `now`)", () => {
  it("isAvailable defaults to the real clock and today's IST date", () => {
    expect(
      isAvailable(LISTING, [], [], { checkIn: "2099-01-01", checkOut: "2099-01-03" }),
    ).toEqual({ ok: true });
    // A 2020 date is always in the past, whatever today is.
    expect(
      isAvailable(LISTING, [], [], { checkIn: "2020-01-01", checkOut: "2020-01-03" }),
    ).toEqual({ ok: false, reason: "TOO_SOON" });
  });

  it("getUnavailableDates defaults to the real clock (future PENDING hold active)", () => {
    const hold: AvailabilityBooking = {
      checkIn: "2099-01-01",
      checkOut: "2099-01-03",
      status: "PENDING",
      expiresAt: "2099-01-01T00:00:00.000Z",
    };
    expect(getUnavailableDates([hold], [], "2099-01-01", "2099-01-05")).toEqual([
      "2099-01-01",
      "2099-01-02",
    ]);
  });
});

describe("getUnavailableDates — guards", () => {
  it("returns an empty list for invalid or reversed windows", () => {
    expect(getUnavailableDates([], [], "bad", "2026-06-20")).toEqual([]);
    expect(getUnavailableDates([], [], "2026-06-10", "2026-02-30")).toEqual([]);
    expect(getUnavailableDates([], [], "2026-06-20", "2026-06-10")).toEqual([]);
    expect(getUnavailableDates([], [], "2026-06-10", "2026-06-10")).toEqual([]);
    expect(
      getUnavailableDayMap(
        [booking("2026-06-12", "2026-06-15")],
        [block("2026-06-10", "2026-06-11")],
        "2026-06-20",
        "2026-06-25",
        { now: NOW },
      ).size,
    ).toBe(0);
  });
});
