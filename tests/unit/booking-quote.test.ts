import { describe, expect, it } from "vitest";
import {
  buildQuote,
  computeStayQuote,
  findAlternativeRanges,
  type QuoteListing,
} from "@/lib/booking-quote";
import type { AvailabilityBlock, AvailabilityBooking } from "@/lib/availability";
import { formatINR } from "@/lib/utils";

/** 2027-01-01 11:30 IST — "today" is 2027-01-01. */
const NOW = new Date("2027-01-01T06:00:00.000Z");

const LISTING: QuoteListing = {
  id: "listing-1",
  basePricePaise: 240000, // ₹2,400
  cleaningFeePaise: 50000, // ₹500
  extraGuestFeePaise: 75000, // ₹750 / extra guest / night
  includedGuests: 2,
  weeklyDiscountPct: 10,
  monthlyDiscountPct: 20,
  minNights: 1,
  maxNights: 60,
  advanceNoticeDays: 0,
  maxGuests: 4,
};

function stay(overrides: Partial<Parameters<typeof computeStayQuote>[0]> = {}) {
  return computeStayQuote({
    listing: LISTING,
    overrides: [],
    bookings: [],
    blocks: [],
    input: {
      checkIn: "2027-01-10",
      checkOut: "2027-01-15",
      adults: 2,
      children: 0,
      infants: 0,
    },
    now: NOW,
    ...overrides,
  });
}

describe("computeStayQuote — totals with two adults", () => {
  it("prices 5 nights at ₹2,400 with ₹500 cleaning and 12% service fee", () => {
    const result = stay();
    if (!result.ok) throw new Error("expected ok");
    expect(result.quote.available).toBe(true);
    expect(result.quote.nights).toBe(5);
    expect(result.quote.nightlyTotalPaise).toBe(1200000);
    expect(result.quote.discountPaise).toBe(0);
    expect(result.quote.extraGuestFeePaise).toBe(0);
    expect(result.quote.cleaningFeePaise).toBe(50000);
    expect(result.quote.serviceFeePaise).toBe(144000);
    expect(result.quote.taxPaise).toBe(0);
    expect(result.quote.totalPaise).toBe(1394000);
    expect(result.quote.totalFormatted).toBe("₹13,940");
    expect(result.quote.currency).toBe("INR");
    expect(result.quote.nightlyBreakdown).toHaveLength(5);
  });

  it("applies the 10% weekly discount on a 7-night stay", () => {
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-17",
        adults: 2,
        children: 0,
        infants: 0,
      },
    });
    if (!result.ok) throw new Error("expected ok");
    expect(result.quote.nightlyTotalPaise).toBe(1512000); // 1,680,000 − 168,000
    expect(result.quote.discountPaise).toBe(168000);
    expect(result.quote.serviceFeePaise).toBe(181440);
    expect(result.quote.totalPaise).toBe(1743440);
    expect(result.quote.totalFormatted).toBe("₹17,434");
  });

  it("charges extra guests beyond includedGuests but not infants", () => {
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 3,
        children: 1,
        infants: 2,
      },
    });
    if (!result.ok) throw new Error("expected ok");
    // 2 extra paying guests × ₹750 × 3 nights = ₹4,500
    expect(result.quote.extraGuestFeePaise).toBe(450000);
    expect(result.quote.nightlyTotalPaise).toBe(720000);
    expect(result.quote.serviceFeePaise).toBe(140400); // 12% of 1,170,000
    expect(result.quote.totalPaise).toBe(1360400);
    expect(result.quote.totalFormatted).toBe("₹13,604");
  });

  it("uses nightly overrides for the covered nights", () => {
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 2,
        children: 0,
        infants: 0,
      },
      overrides: [
        {
          startDate: new Date("2027-01-11T00:00:00.000Z"),
          endDate: new Date("2027-01-12T00:00:00.000Z"),
          nightlyPricePaise: 300000,
        },
      ],
    });
    if (!result.ok) throw new Error("expected ok");
    expect(result.quote.nightlyBreakdown.map((n) => n.pricePaise)).toEqual([
      240000, 300000, 240000,
    ]);
    expect(result.quote.nightlyTotalPaise).toBe(780000);
    expect(result.quote.serviceFeePaise).toBe(93600);
    expect(result.quote.totalPaise).toBe(923600);
    expect(result.quote.totalFormatted).toBe("₹9,236");
  });
});

describe("computeStayQuote — unavailable stays (conflict UX)", () => {
  it("returns DATE_UNAVAILABLE + 3 nearest alternatives when a night is booked", () => {
    const bookings: AvailabilityBooking[] = [
      { checkIn: "2027-01-11", checkOut: "2027-01-13", status: "CONFIRMED" },
    ];
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 2,
        children: 0,
        infants: 0,
      },
      bookings,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.code).toBe("DATE_UNAVAILABLE");
    expect(result.status).toBe(409);
    expect(result.reason).toBe("BOOKED");
    expect(result.alternatives).toEqual([
      { checkIn: "2027-01-08", checkOut: "2027-01-11", nights: 3, totalPaise: 856400 },
      { checkIn: "2027-01-13", checkOut: "2027-01-16", nights: 3, totalPaise: 856400 },
      { checkIn: "2027-01-07", checkOut: "2027-01-10", nights: 3, totalPaise: 856400 },
    ]);
    // The unavailable reply still carries a priced quote for the requested range.
    expect(result.quote?.available).toBe(false);
    expect(result.quote?.nights).toBe(3);
    expect(result.quote?.totalPaise).toBe(856400);
  });

  it("returns BLOCKED alternatives for calendar blocks", () => {
    const blocks: AvailabilityBlock[] = [
      { startDate: "2027-01-12", endDate: "2027-01-14" },
    ];
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 2,
        children: 0,
        infants: 0,
      },
      blocks,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.reason).toBe("BLOCKED");
    expect(result.code).toBe("DATE_UNAVAILABLE");
    expect(result.alternatives.length).toBe(3);
    for (const alternative of result.alternatives) {
      expect(alternative.nights).toBe(3);
    }
  });

  it("respects the listing's minNights for alternatives", () => {
    const result = stay({
      listing: { ...LISTING, minNights: 4 },
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 2,
        children: 0,
        infants: 0,
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.reason).toBe("MIN_NIGHTS");
    expect(result.code).toBe("MIN_NIGHTS");
    expect(result.status).toBe(422);
    expect(result.message).toBe("Minimum stay is 4 nights.");
    expect(result.alternatives).toEqual([]);
  });

  it("rejects too many guests with MAX_GUESTS (422)", () => {
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-12",
        adults: 4,
        children: 1,
        infants: 0,
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.reason).toBe("MAX_GUESTS");
    expect(result.code).toBe("MAX_GUESTS");
    expect(result.status).toBe(422);
    expect(result.message).toBe("This stay allows up to 4 guests.");
    expect(result.alternatives).toEqual([]);
  });

  it("rejects check-ins inside the advance-notice window (409, no alternatives)", () => {
    const result = stay({ listing: { ...LISTING, advanceNoticeDays: 10 } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.reason).toBe("TOO_SOON");
    expect(result.code).toBe("DATE_UNAVAILABLE");
    expect(result.status).toBe(409);
    expect(result.alternatives).toEqual([]);
  });

  it("rejects stays longer than maxNights with a clear message", () => {
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-03-30",
        adults: 2,
        children: 0,
        infants: 0,
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.reason).toBe("MAX_NIGHTS");
    expect(result.code).toBe("DATE_UNAVAILABLE");
    expect(result.status).toBe(409);
    expect(result.message).toBe("Maximum stay is 60 nights.");
  });

  it("returns INVALID_RANGE with a null quote when check-out is not after check-in", () => {
    const result = stay({
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-10",
        adults: 2,
        children: 0,
        infants: 0,
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected unavailable");
    expect(result.reason).toBe("INVALID_RANGE");
    expect(result.code).toBe("DATE_UNAVAILABLE");
    expect(result.status).toBe(409);
    expect(result.quote).toBeNull();
    expect(result.alternatives).toEqual([]);
  });
});

describe("PENDING holds in quotes", () => {
  it("blocks dates for an active hold and ignores an expired one", () => {
    const active: AvailabilityBooking = {
      checkIn: "2027-01-10",
      checkOut: "2027-01-15",
      status: "PENDING",
      expiresAt: new Date(NOW.getTime() + 10 * 60_000),
    };
    const expired: AvailabilityBooking = {
      ...active,
      expiresAt: new Date(NOW.getTime() - 60_000),
    };
    expect(stay({ bookings: [active] }).ok).toBe(false);
    expect(stay({ bookings: [expired] }).ok).toBe(true);
  });
});

describe("buildQuote", () => {
  it("returns the raw quote shape with en-IN grouping", () => {
    const quote = buildQuote({
      listing: LISTING,
      overrides: [],
      input: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-15",
        adults: 2,
        children: 0,
        infants: 0,
      },
    });
    expect(quote.available).toBe(true);
    expect(quote.totalFormatted).toBe(formatINR(quote.totalPaise));
    expect(quote.currency).toBe("INR");
    expect(quote.minNights).toBe(1);
  });

  it("exposes the effective fee and tax percentages used in the quote", () => {
    const input = {
      checkIn: "2027-01-10",
      checkOut: "2027-01-15",
      adults: 2,
      children: 0,
      infants: 0,
    };
    const defaults = buildQuote({ listing: LISTING, overrides: [], input });
    expect(defaults.serviceFeePct).toBe(12);
    expect(defaults.taxPct).toBe(0);

    const custom = buildQuote({
      listing: LISTING,
      overrides: [],
      input,
      fees: { serviceFeePct: 8, taxPct: 5 },
    });
    expect(custom.serviceFeePct).toBe(8);
    expect(custom.taxPct).toBe(5);
    expect(custom.serviceFeePaise).toBe(96000); // 8% of ₹12,000 nightly
    expect(custom.taxPaise).toBeGreaterThan(0);
    expect(custom.totalPaise).toBe(
      custom.nightlyTotalPaise -
        custom.discountPaise +
        custom.extraGuestFeePaise +
        custom.cleaningFeePaise +
        custom.serviceFeePaise +
        custom.taxPaise,
    );
  });
});

describe("findAlternativeRanges", () => {
  it("returns [] for an invalid requested range and honours limit", () => {
    expect(
      findAlternativeRanges({
        listing: LISTING,
        overrides: [],
        bookings: [],
        blocks: [],
        requested: {
          checkIn: "2027-01-10",
          checkOut: "2027-01-10",
          adults: 2,
          children: 0,
          infants: 0,
        },
        now: NOW,
      }),
    ).toEqual([]);

    const limited = findAlternativeRanges({
      listing: LISTING,
      overrides: [],
      bookings: [],
      blocks: [],
      requested: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 2,
        children: 0,
        infants: 0,
      },
      now: NOW,
      limit: 1,
    });
    expect(limited).toHaveLength(1);
    // Nearest later range wins the tie first.
    expect(limited[0]?.checkIn).toBe("2027-01-11");
  });

  it("skips unavailable candidates and searches from the requested check-in", () => {
    const alternatives = findAlternativeRanges({
      listing: LISTING,
      overrides: [],
      bookings: [
        { checkIn: "2027-01-11", checkOut: "2027-01-13", status: "CONFIRMED" },
      ],
      blocks: [],
      requested: {
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        adults: 2,
        children: 0,
        infants: 0,
      },
      now: NOW,
      limit: 2,
    });
    expect(alternatives.map((a) => a.checkIn)).toEqual(["2027-01-08", "2027-01-13"]);
  });
});
