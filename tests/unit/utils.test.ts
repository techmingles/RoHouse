import { describe, expect, it } from "vitest";
import {
  formatDateIST,
  formatDateRangeIST,
  formatINR,
  formatIndianPhone,
  formatTimeLabel,
  isValidIsoDate,
  nightsBetween,
  normalizeIndianPhone,
  rupeesToPaise,
} from "@/lib/utils";

describe("formatINR (paise → ₹, en-IN grouping)", () => {
  it("formats whole rupees without decimals", () => {
    expect(formatINR(1500000)).toBe("₹15,000");
    expect(formatINR(250000)).toBe("₹2,500");
    expect(formatINR(0)).toBe("₹0");
  });

  it("uses Indian digit grouping", () => {
    expect(formatINR(12500000)).toBe("₹1,25,000");
    expect(formatINR(1000000000)).toBe("₹1,00,00,000");
  });

  it("rounds to nearest rupee by default and supports paise", () => {
    expect(formatINR(199)).toBe("₹2");
    expect(formatINR(150050, { decimals: true })).toBe("₹1,500.50");
  });

  it("handles invalid numbers safely", () => {
    expect(formatINR(Number.NaN)).toBe("₹0");
  });

  it("converts rupees to paise as integers", () => {
    expect(rupeesToPaise(2500)).toBe(250000);
    expect(rupeesToPaise(1499.99)).toBe(149999);
  });
});

describe("nightsBetween (calendar dates, UTC-safe)", () => {
  it("counts nights across a normal range", () => {
    expect(nightsBetween("2026-06-12", "2026-06-17")).toBe(5);
  });

  it("returns 0 for same-day", () => {
    expect(nightsBetween("2026-06-12", "2026-06-12")).toBe(0);
  });

  it("returns negative for reversed ranges", () => {
    expect(nightsBetween("2026-06-17", "2026-06-12")).toBe(-5);
  });

  it("is correct across month, year and leap boundaries", () => {
    expect(nightsBetween("2026-01-31", "2026-02-02")).toBe(2);
    expect(nightsBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(nightsBetween("2028-02-28", "2028-03-01")).toBe(2);
  });

  it("returns NaN for malformed or impossible dates", () => {
    expect(nightsBetween("12-06-2026", "2026-06-17")).toBeNaN();
    expect(nightsBetween("2026-02-30", "2026-03-05")).toBeNaN();
    expect(nightsBetween("", "")).toBeNaN();
  });
});

describe("isValidIsoDate", () => {
  it("accepts real dates", () => {
    expect(isValidIsoDate("2026-06-12")).toBe(true);
    expect(isValidIsoDate("2028-02-29")).toBe(true);
  });
  it("rejects impossible dates and bad formats", () => {
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("12 Jun 2026")).toBe(false);
  });
});

describe("normalizeIndianPhone (+91, 10-digit starting 6–9)", () => {
  it("accepts plain 10-digit numbers", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("6123456789")).toBe("+916123456789");
  });

  it("accepts +91, 0-prefix, spaces and hyphens", () => {
    expect(normalizeIndianPhone("+91 98765 43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("098765-43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("919876543210")).toBe("+919876543210");
  });

  it("rejects invalid numbers", () => {
    expect(normalizeIndianPhone("5876543210")).toBeNull(); // starts with 5
    expect(normalizeIndianPhone("98765")).toBeNull(); // too short
    expect(normalizeIndianPhone("98765432101")).toBeNull(); // too long
    expect(normalizeIndianPhone("+1 415 555 2671")).toBeNull();
    expect(normalizeIndianPhone("")).toBeNull();
  });

  it("formats E.164 for display", () => {
    expect(formatIndianPhone("+919876543210")).toBe("+91 98765 43210");
    expect(formatIndianPhone(null)).toBe("");
  });
});

describe("IST date formatting", () => {
  it("formats calendar dates without shifting the day", () => {
    expect(formatDateIST("2026-06-12")).toBe("12 Jun 2026");
    expect(formatDateIST("2026-06-12", "long")).toContain("12 Jun 2026");
  });

  it("formats a same-month range compactly", () => {
    expect(formatDateRangeIST("2026-06-12", "2026-06-17")).toBe("12–17 Jun 2026");
    expect(formatDateRangeIST("2026-06-28", "2026-07-02")).toBe(
      "28 Jun 2026 – 2 Jul 2026",
    );
  });

  it("renders IST wall-clock times", () => {
    expect(formatTimeLabel("13:00")).toBe("1:00 pm");
    expect(formatTimeLabel("11:00")).toBe("11:00 am");
    expect(formatTimeLabel("00:30")).toBe("12:30 am");
    expect(formatTimeLabel("12:00")).toBe("12:00 pm");
  });
});
