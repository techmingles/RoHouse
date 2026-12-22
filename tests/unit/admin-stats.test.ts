import { describe, expect, it } from "vitest";
import {
  buildMonthlySeries,
  computeOccupancy,
  isConfirmedBooking,
  isPaidBooking,
  istDateKey,
  istMonthKey,
  parseAdminRange,
  rangeDays,
  shiftIsoDate,
  summarizeBookings,
  type StatsBookingRecord,
} from "@/lib/admin/stats-calc";

function at(iso: string): Date {
  return new Date(iso);
}

describe("range + IST date helpers", () => {
  it("parses admin ranges with a 30d default", () => {
    expect(parseAdminRange("7d")).toBe("7d");
    expect(parseAdminRange("12m")).toBe("12m");
    expect(parseAdminRange("bogus")).toBe("30d");
    expect(parseAdminRange(null)).toBe("30d");
    expect(rangeDays("90d")).toBe(90);
    expect(rangeDays("12m")).toBe(365);
  });

  it("buckets timestamps in IST", () => {
    expect(istDateKey(at("2026-12-31T18:29:59Z"))).toBe("2026-12-31");
    expect(istDateKey(at("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
    expect(istMonthKey(at("2026-01-31T19:00:00Z"))).toBe("2026-02");
  });

  it("shifts ISO calendar dates by whole days", () => {
    expect(shiftIsoDate("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftIsoDate("2027-02-28", 1)).toBe("2027-03-01");
  });
});

describe("booking classifiers", () => {
  it("counts only paid confirmed/completed bookings as revenue", () => {
    expect(isPaidBooking({ status: "CONFIRMED", paymentStatus: "PAID" })).toBe(true);
    expect(isPaidBooking({ status: "COMPLETED", paymentStatus: "PAID" })).toBe(true);
    expect(isPaidBooking({ status: "CONFIRMED", paymentStatus: "PENDING" })).toBe(
      false,
    );
    expect(isPaidBooking({ status: "PENDING", paymentStatus: "PAID" })).toBe(false);
    expect(isPaidBooking({ status: "CANCELLED", paymentStatus: "PAID" })).toBe(false);
    expect(isPaidBooking({ status: "REFUNDED", paymentStatus: "REFUNDED" })).toBe(
      false,
    );
    expect(isConfirmedBooking({ status: "COMPLETED" })).toBe(true);
    expect(isConfirmedBooking({ status: "PENDING" })).toBe(false);
  });
});

describe("buildMonthlySeries", () => {
  const now = at("2026-03-15T10:00:00Z");

  it("returns 12 buckets ending with the current IST month", () => {
    const series = buildMonthlySeries([], now);
    expect(series).toHaveLength(12);
    expect(series[0]?.month).toBe("2025-04");
    expect(series[0]?.period).toBe("Apr 2025");
    expect(series[11]?.month).toBe("2026-03");
    expect(series[11]?.period).toBe("Mar 2026");
    expect(series.every((point) => point.revenuePaise === 0)).toBe(true);
  });

  it("buckets paid bookings by their IST creation month", () => {
    const bookings = [
      // 2026-01-31 19:00 UTC is 2026-02-01 00:30 IST.
      {
        status: "CONFIRMED",
        paymentStatus: "PAID",
        totalPaise: 300000,
        createdAt: at("2026-01-31T19:00:00Z"),
      },
      {
        status: "COMPLETED",
        paymentStatus: "PAID",
        totalPaise: 200000,
        createdAt: at("2026-02-20T10:00:00Z"),
      },
      {
        status: "CONFIRMED",
        paymentStatus: "PENDING",
        totalPaise: 999000,
        createdAt: at("2026-02-21T10:00:00Z"),
      },
      {
        status: "CANCELLED",
        paymentStatus: "PAID",
        totalPaise: 888000,
        createdAt: at("2026-02-22T10:00:00Z"),
      },
      // Before the 12-month window.
      {
        status: "CONFIRMED",
        paymentStatus: "PAID",
        totalPaise: 700000,
        createdAt: at("2025-01-10T10:00:00Z"),
      },
    ];
    const series = buildMonthlySeries(bookings, now);
    const feb = series.find((point) => point.month === "2026-02");
    expect(feb).toMatchObject({ revenuePaise: 500000, bookings: 2 });
    const total = series.reduce((sum, point) => sum + point.revenuePaise, 0);
    expect(total).toBe(500000);
  });
});

describe("computeOccupancy", () => {
  const booking = (status: string, checkIn: string, checkOut: string) => ({
    status,
    checkIn: at(`${checkIn}T00:00:00Z`),
    checkOut: at(`${checkOut}T00:00:00Z`),
  });

  it("returns zero when there are no available nights", () => {
    expect(
      computeOccupancy({
        bookings: [],
        publishedListings: 0,
        windowStartIso: "2027-01-01",
        windowEndIso: "2027-01-11",
      }),
    ).toEqual({ occupiedNights: 0, availableNights: 0, pct: 0 });
  });

  it("intersects confirmed/completed nights with the window", () => {
    const result = computeOccupancy({
      bookings: [
        booking("CONFIRMED", "2027-01-02", "2027-01-05"), // 3 nights inside
        booking("COMPLETED", "2026-12-30", "2027-01-02"), // 1 night inside
        booking("PENDING", "2027-01-03", "2027-01-08"), // ignored
        booking("CANCELLED", "2027-01-04", "2027-01-07"), // ignored
      ],
      publishedListings: 2,
      windowStartIso: "2027-01-01",
      windowEndIso: "2027-01-11",
    });
    // 10 days x 2 listings = 20 available; 4 occupied => 20%.
    expect(result).toEqual({ occupiedNights: 4, availableNights: 20, pct: 20 });
  });

  it("clamps occupancy at 100%", () => {
    const result = computeOccupancy({
      bookings: [
        booking("CONFIRMED", "2027-01-01", "2027-01-11"),
        booking("CONFIRMED", "2027-01-01", "2027-01-11"),
        booking("CONFIRMED", "2027-01-01", "2027-01-11"),
      ],
      publishedListings: 1,
      windowStartIso: "2027-01-01",
      windowEndIso: "2027-01-11",
    });
    expect(result.occupiedNights).toBe(30);
    expect(result.pct).toBe(100);
  });
});

describe("summarizeBookings", () => {
  const make = (
    status: string,
    paymentStatus: string,
    totalPaise: number,
    nights: number,
  ): Pick<
    StatsBookingRecord,
    "status" | "paymentStatus" | "totalPaise" | "nights"
  > => ({
    status,
    paymentStatus,
    totalPaise,
    nights,
  });

  it("totals revenue, bookings and the average nightly rate", () => {
    const summary = summarizeBookings([
      make("CONFIRMED", "PAID", 300000, 3),
      make("COMPLETED", "PAID", 100000, 1),
      make("CONFIRMED", "PENDING", 50000, 2),
      make("PENDING", "PAID", 40000, 1),
      make("CANCELLED", "PAID", 90000, 3),
    ]);
    expect(summary).toEqual({
      revenuePaise: 400000,
      confirmedBookings: 3,
      paidBookings: 2,
      pendingBookings: 1,
      paidNights: 4,
      averageNightlyPaise: 100000,
    });
  });

  it("handles an empty booking list", () => {
    expect(summarizeBookings([])).toEqual({
      revenuePaise: 0,
      confirmedBookings: 0,
      paidBookings: 0,
      pendingBookings: 0,
      paidNights: 0,
      averageNightlyPaise: 0,
    });
  });
});
