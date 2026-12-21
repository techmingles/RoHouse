import { describe, expect, it } from "vitest";
import { buildNightlyPrices, calculatePrice, type PriceInput } from "@/lib/pricing";
import { formatINR, normalizeIndianPhone } from "@/lib/utils";

const BASE = 250000; // ₹2,500

function datesFrom(start: string, count: number): string[] {
  const out: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  for (let i = 0; i < count; i += 1) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function nightly(pricePaise: number, count: number, start = "2026-06-10") {
  return datesFrom(start, count).map((date) => ({ date, pricePaise }));
}

function baseInput(overrides: Partial<PriceInput> = {}): PriceInput {
  return {
    nightly: nightly(BASE, 5),
    cleaningFeePaise: 100000,
    extraGuestFeePaise: 0,
    includedGuests: 2,
    adults: 2,
    children: 0,
    serviceFeePct: 12,
    taxPct: 0,
    ...overrides,
  };
}

describe("calculatePrice — reference cases (dev/07 table)", () => {
  it("1. 1 night with no fees → total equals the nightly price", () => {
    const result = calculatePrice(
      baseInput({
        nightly: nightly(BASE, 1),
        cleaningFeePaise: 0,
        serviceFeePct: 0,
      }),
    );
    expect(result.nights).toBe(1);
    expect(result.nightlyTotalPaise).toBe(250000);
    expect(result.serviceFeePaise).toBe(0);
    expect(result.totalPaise).toBe(250000);
  });

  it("2. 5 nights @ ₹2,500 + ₹1,000 cleaning + 12% service → ₹15,000", () => {
    const result = calculatePrice(baseInput());
    expect(result).toEqual({
      nights: 5,
      nightlyTotalPaise: 1250000,
      discountPct: 0,
      discountPaise: 0,
      extraGuestFeePaise: 0,
      cleaningFeePaise: 100000,
      subtotalPaise: 1250000,
      serviceFeePaise: 150000,
      taxPaise: 0,
      totalPaise: 1500000,
      currency: "INR",
    });
    expect(formatINR(result.totalPaise)).toBe("₹15,000");
  });

  it("3. 7 nights at 10% weekly discount — discount applies to nightly sum only", () => {
    const result = calculatePrice(
      baseInput({ nightly: nightly(BASE, 7), weeklyDiscountPct: 10 }),
    );
    expect(result.discountPct).toBe(10);
    expect(result.discountPaise).toBe(175000);
    expect(result.nightlyTotalPaise).toBe(1575000);
    // Service fee is on (nightlyTotal + extraGuestFee) = 1,575,000 → 189,000.
    // Cleaning is not discounted and not part of the service-fee base.
    expect(result.serviceFeePaise).toBe(189000);
    expect(result.cleaningFeePaise).toBe(100000);
    expect(result.totalPaise).toBe(1864000);
  });

  it("4. 28 nights with weekly + monthly discounts — only the larger applies, never stacked", () => {
    const input = baseInput({
      nightly: nightly(BASE, 28),
      cleaningFeePaise: 0,
      serviceFeePct: 0,
      weeklyDiscountPct: 10,
      monthlyDiscountPct: 20,
    });
    const result = calculatePrice(input);
    expect(result.discountPct).toBe(20);
    expect(result.discountPaise).toBe(1400000); // 20% of 70,00,000 paise
    expect(result.nightlyTotalPaise).toBe(5600000);
    expect(result.totalPaise).toBe(5600000);

    // The larger discount wins in either direction.
    const weeklyWins = calculatePrice({
      ...input,
      weeklyDiscountPct: 25,
      monthlyDiscountPct: 20,
    });
    expect(weeklyWins.discountPct).toBe(25);
    expect(weeklyWins.discountPaise).toBe(1750000);
  });

  it("5. 6 nights — no weekly discount", () => {
    const result = calculatePrice(
      baseInput({ nightly: nightly(BASE, 6), weeklyDiscountPct: 10 }),
    );
    expect(result.discountPct).toBe(0);
    expect(result.discountPaise).toBe(0);
    expect(result.nightlyTotalPaise).toBe(1500000);
  });

  it("6. Extra guests: 4 guests, 2 included, ₹700/night over 3 nights → 2 × 70,000 × 3", () => {
    const result = calculatePrice(
      baseInput({
        nightly: nightly(100000, 3),
        cleaningFeePaise: 0,
        extraGuestFeePaise: 70000,
        includedGuests: 2,
        adults: 3,
        children: 1,
      }),
    );
    expect(result.extraGuestFeePaise).toBe(420000);
    expect(result.subtotalPaise).toBe(720000); // 300,000 + 420,000
    expect(result.serviceFeePaise).toBe(86400); // 12% of 720,000
    expect(result.totalPaise).toBe(806400);
  });

  it("7. Infants are excluded from guest count and extra-guest fee", () => {
    const withoutInfants = baseInput({
      nightly: nightly(100000, 3),
      extraGuestFeePaise: 70000,
      includedGuests: 2,
      adults: 2,
      children: 0,
    });
    const withInfants = calculatePrice({ ...withoutInfants, infants: 3 });
    const without = calculatePrice(withoutInfants);
    expect(withInfants).toEqual(without);
    expect(withInfants.extraGuestFeePaise).toBe(0);
  });

  it("8. Price overrides covering 2 of 5 nights — those nights use the override price", () => {
    const stayNights = buildNightlyPrices({
      checkIn: "2026-12-24",
      checkOut: "2026-12-29",
      basePricePaise: BASE,
      overrides: [
        {
          startDate: "2026-12-25",
          endDate: "2026-12-27",
          nightlyPricePaise: 320000,
        },
      ],
    });
    expect(stayNights).toEqual([
      { date: "2026-12-24", pricePaise: 250000 },
      { date: "2026-12-25", pricePaise: 320000 },
      { date: "2026-12-26", pricePaise: 320000 },
      { date: "2026-12-27", pricePaise: 250000 },
      { date: "2026-12-28", pricePaise: 250000 },
    ]);

    const result = calculatePrice(
      baseInput({ nightly: stayNights, cleaningFeePaise: 0 }),
    );
    expect(result.nightlyTotalPaise).toBe(1390000); // 3×250000 + 2×320000
    expect(result.serviceFeePaise).toBe(166800);
    expect(result.totalPaise).toBe(1556800);
  });

  it("9. Overlapping overrides — last one supplied wins per night", () => {
    const stayNights = buildNightlyPrices({
      checkIn: "2026-12-24",
      checkOut: "2026-12-29",
      basePricePaise: BASE,
      overrides: [
        // Date objects are accepted too (as returned by Prisma @db.Date).
        {
          startDate: new Date("2026-12-24T00:00:00.000Z"),
          endDate: new Date("2026-12-28T00:00:00.000Z"),
          nightlyPricePaise: 320000,
        },
        {
          startDate: "2026-12-26",
          endDate: "2026-12-30",
          nightlyPricePaise: 410000,
        },
      ],
    });
    expect(stayNights.map((n) => n.pricePaise)).toEqual([
      320000, 320000, 410000, 410000, 410000,
    ]);
  });

  it("10. Tax 8% is applied on (subtotal + cleaning + service)", () => {
    const result = calculatePrice(
      baseInput({
        nightly: nightly(100000, 2),
        cleaningFeePaise: 50000,
        taxPct: 8,
      }),
    );
    expect(result.subtotalPaise).toBe(200000);
    expect(result.serviceFeePaise).toBe(24000);
    expect(result.taxPaise).toBe(21920); // 8% of 274,000
    expect(result.totalPaise).toBe(295920);
  });

  it("11. Rounding: 12% of 3,333 paise rounds half-up to 400", () => {
    const result = calculatePrice(
      baseInput({ nightly: nightly(3333, 1), cleaningFeePaise: 0 }),
    );
    expect(result.serviceFeePaise).toBe(400);
    expect(result.totalPaise).toBe(3733);
  });

  it("12. Zero cleaning fee is omitted from the total correctly", () => {
    const result = calculatePrice(baseInput({ cleaningFeePaise: 0 }));
    expect(result.cleaningFeePaise).toBe(0);
    expect(result.totalPaise).toBe(1400000); // 1,250,000 + 0 + 150,000 + 0
  });

  it("13. Output keys are always present and every amount is an integer", () => {
    const result = calculatePrice(baseInput());
    expect(Object.keys(result).sort()).toEqual(
      [
        "cleaningFeePaise",
        "currency",
        "discountPct",
        "discountPaise",
        "extraGuestFeePaise",
        "nightlyTotalPaise",
        "nights",
        "serviceFeePaise",
        "subtotalPaise",
        "taxPaise",
        "totalPaise",
      ].sort(),
    );
    for (const value of Object.values(result)) {
      if (typeof value === "number") expect(Number.isInteger(value)).toBe(true);
    }
    expect(result.currency).toBe("INR");
  });

  it("14. Deterministic: same input twice produces deep-equal output", () => {
    const input = baseInput({
      nightly: nightly(BASE, 7),
      weeklyDiscountPct: 10,
      taxPct: 5,
    });
    expect(calculatePrice(input)).toEqual(calculatePrice(input));
  });

  it("15. Does not mutate its input (deep-frozen input)", () => {
    const input = baseInput({ weeklyDiscountPct: 10 });
    const frozen = Object.freeze({
      ...input,
      nightly: Object.freeze(input.nightly.map((n) => Object.freeze({ ...n }))),
    }) as PriceInput;
    const before = JSON.stringify(frozen);
    expect(() => calculatePrice(frozen)).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it("16. Formats paise with Indian digit grouping", () => {
    expect(formatINR(1500000)).toBe("₹15,000");
    expect(formatINR(12500000)).toBe("₹1,25,000");
  });

  it("17. Normalizes Indian mobile numbers and rejects bad ones", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("5876543210")).toBeNull();
  });

  it("18. Winter peak override ₹3,200 over base ₹2,500 bills override nights at 3,20,000 paise", () => {
    const stayNights = buildNightlyPrices({
      checkIn: "2026-12-26",
      checkOut: "2026-12-31",
      basePricePaise: BASE,
      overrides: [
        {
          startDate: "2026-12-25",
          endDate: "2026-12-28",
          nightlyPricePaise: 320000,
        },
      ],
    });
    const result = calculatePrice(
      baseInput({ nightly: stayNights, cleaningFeePaise: 0 }),
    );
    expect(stayNights.find((n) => n.date === "2026-12-26")?.pricePaise).toBe(320000);
    expect(stayNights.find((n) => n.date === "2026-12-27")?.pricePaise).toBe(320000);
    expect(stayNights.find((n) => n.date === "2026-12-28")?.pricePaise).toBe(250000);
    expect(result.nightlyTotalPaise).toBe(1390000);
  });
});

describe("calculatePrice — edge cases & validation", () => {
  it("returns all-zero totals for an empty stay", () => {
    const result = calculatePrice(baseInput({ nightly: [], cleaningFeePaise: 0 }));
    expect(result).toEqual({
      nights: 0,
      nightlyTotalPaise: 0,
      discountPct: 0,
      discountPaise: 0,
      extraGuestFeePaise: 0,
      cleaningFeePaise: 0,
      subtotalPaise: 0,
      serviceFeePaise: 0,
      taxPaise: 0,
      totalPaise: 0,
      currency: "INR",
    });
  });

  it("honours custom weekly/monthly minimum-night thresholds", () => {
    const result = calculatePrice(
      baseInput({
        nightly: nightly(BASE, 3),
        cleaningFeePaise: 0,
        serviceFeePct: 0,
        weeklyDiscountPct: 10,
        weeklyMinNights: 3,
      }),
    );
    expect(result.discountPct).toBe(10);
    expect(result.discountPaise).toBe(75000);
    expect(result.totalPaise).toBe(675000);
  });

  it("rounds exactly .5 up on fee percentages", () => {
    // 12% of 1,250 = 150 exactly; 12% of 1,246 = 149.52 → 150; 50% of 1,001 = 500.5 → 501
    const result = calculatePrice(
      baseInput({
        nightly: nightly(1001, 1),
        cleaningFeePaise: 0,
        serviceFeePct: 50,
      }),
    );
    expect(result.serviceFeePaise).toBe(501);
  });

  it("rejects invalid money inputs", () => {
    expect(() => calculatePrice(baseInput({ cleaningFeePaise: -1 }))).toThrow(
      RangeError,
    );
    expect(() => calculatePrice(baseInput({ cleaningFeePaise: 10.5 }))).toThrow(
      RangeError,
    );
    expect(() =>
      calculatePrice(
        baseInput({ nightly: [{ date: "2026-06-10", pricePaise: -100 }] }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      calculatePrice(
        baseInput({ nightly: [{ date: "2026-06-10", pricePaise: 99.9 }] }),
      ),
    ).toThrow(RangeError);
    expect(() => calculatePrice(baseInput({ extraGuestFeePaise: Number.NaN }))).toThrow(
      RangeError,
    );
    expect(() => calculatePrice(baseInput({ adults: -1 }))).toThrow(RangeError);
    expect(() => calculatePrice(baseInput({ children: 1.5 }))).toThrow(RangeError);
    expect(() => calculatePrice(baseInput({ includedGuests: -2 }))).toThrow(RangeError);
  });

  it("rejects invalid percentages", () => {
    expect(() => calculatePrice(baseInput({ serviceFeePct: -1 }))).toThrow(RangeError);
    expect(() => calculatePrice(baseInput({ serviceFeePct: 101 }))).toThrow(RangeError);
    expect(() => calculatePrice(baseInput({ taxPct: Number.NaN }))).toThrow(RangeError);
    expect(() => calculatePrice(baseInput({ weeklyDiscountPct: 120 }))).toThrow(
      RangeError,
    );
    expect(() => calculatePrice(baseInput({ monthlyDiscountPct: -5 }))).toThrow(
      RangeError,
    );
  });
});

describe("buildNightlyPrices", () => {
  it("expands nights across month and year boundaries", () => {
    const result = buildNightlyPrices({
      checkIn: "2026-12-30",
      checkOut: "2027-01-02",
      basePricePaise: BASE,
    });
    expect(result).toEqual([
      { date: "2026-12-30", pricePaise: 250000 },
      { date: "2026-12-31", pricePaise: 250000 },
      { date: "2027-01-01", pricePaise: 250000 },
    ]);
  });

  it("returns an empty list for invalid or reversed dates", () => {
    expect(
      buildNightlyPrices({
        checkIn: "not-a-date",
        checkOut: "2026-06-15",
        basePricePaise: BASE,
      }),
    ).toEqual([]);
    expect(
      buildNightlyPrices({
        checkIn: "2026-06-15",
        checkOut: "2026-06-15",
        basePricePaise: BASE,
      }),
    ).toEqual([]);
  });
});
