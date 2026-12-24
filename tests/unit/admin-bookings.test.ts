import { describe, expect, it } from "vitest";
import {
  buildCalendarDays,
  calendarRangeLabel,
  clipRangeToWindow,
  defaultCalendarMonth,
  MAX_CALENDAR_RANGE_DAYS,
  monthStartIso,
  nextCalendarMonth,
  nextMonthStartIso,
  prevCalendarMonth,
  rangesOverlap,
} from "@/lib/admin/calendar-calc";
import {
  adminBookingQuerySchema,
  adminBookingsHref,
  adminCalendarHref,
  adminCalendarQuerySchema,
  adminBookingCancelSchema,
  adminBookingUpdateSchema,
  adminBookingParamsToObject,
  manualBookingSchema,
  parseAdminBookingQuery,
  parseAdminCalendarQuery,
  placeBlockSchema,
  resolveCalendarRange,
} from "@/lib/validation/admin-bookings";

const UUID = "11111111-2222-3333-4444-555555555555";
const NOW = new Date("2026-12-24T10:00:00Z"); // 15:30 IST

describe("calendar range math", () => {
  it("computes month boundaries in IST", () => {
    expect(monthStartIso("2026-12-24")).toBe("2026-12-01");
    expect(nextMonthStartIso("2026-12-01")).toBe("2027-01-01");
    expect(nextMonthStartIso("2026-12-31")).toBe("2027-01-01");
    expect(defaultCalendarMonth(NOW)).toEqual({
      from: "2026-12-01",
      to: "2027-01-01",
    });
  });

  it("uses IST date even near UTC midnight", () => {
    // 2026-12-31T20:00Z is already 1 Jan 2027 in IST.
    expect(defaultCalendarMonth(new Date("2026-12-31T20:00:00Z"))).toEqual({
      from: "2027-01-01",
      to: "2027-02-01",
    });
  });

  it("navigates previous and next calendar months", () => {
    expect(prevCalendarMonth("2027-01-01")).toEqual({
      from: "2026-12-01",
      to: "2027-01-01",
    });
    expect(prevCalendarMonth("2026-03-01")).toEqual({
      from: "2026-02-01",
      to: "2026-03-01",
    });
    expect(nextCalendarMonth("2026-12-01")).toEqual({
      from: "2027-01-01",
      to: "2027-02-01",
    });
  });

  it("builds inclusive day columns for a half-open window", () => {
    expect(buildCalendarDays("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
    expect(buildCalendarDays("2026-12-10", "2026-12-10")).toEqual([]);
    expect(buildCalendarDays("2026-12-10", "2026-12-09")).toEqual([]);
  });

  it("clips ranges to the visible window", () => {
    expect(
      clipRangeToWindow("2026-11-28", "2026-12-03", "2026-12-01", "2027-01-01"),
    ).toEqual({ startDate: "2026-12-01", endDate: "2026-12-03" });
    expect(
      clipRangeToWindow("2026-12-30", "2027-01-04", "2026-12-01", "2027-01-01"),
    ).toEqual({ startDate: "2026-12-30", endDate: "2027-01-01" });
    expect(
      clipRangeToWindow("2027-01-01", "2027-01-04", "2026-12-01", "2027-01-01"),
    ).toBeNull();
    expect(
      clipRangeToWindow("2026-11-01", "2026-11-05", "2026-12-01", "2027-01-01"),
    ).toBeNull();
  });

  it("treats checkout day as free in overlap checks", () => {
    const selection = { startDate: "2026-12-05", endDate: "2026-12-08" };
    expect(
      rangesOverlap({ startDate: "2026-12-01", endDate: "2026-12-05" }, selection),
    ).toBe(false);
    expect(
      rangesOverlap({ startDate: "2026-12-08", endDate: "2026-12-10" }, selection),
    ).toBe(false);
    expect(
      rangesOverlap({ startDate: "2026-12-04", endDate: "2026-12-06" }, selection),
    ).toBe(true);
    expect(
      rangesOverlap({ startDate: "2026-12-06", endDate: "2026-12-12" }, selection),
    ).toBe(true);
  });

  it("formats range labels for months and arbitrary windows", () => {
    expect(calendarRangeLabel("2026-12-01", "2027-01-01")).toBe("December 2026");
    expect(calendarRangeLabel("2026-11-24", "2026-12-24")).toBe(
      "24 November – 23 December 2026",
    );
    expect(calendarRangeLabel("2026-12-24", "2027-01-24")).toBe(
      "24 December 2026 – 23 January 2027",
    );
  });
});

describe("calendar query parsing", () => {
  it("defaults to the current IST month", () => {
    expect(parseAdminCalendarQuery({}, NOW)).toEqual({
      from: "2026-12-01",
      to: "2027-01-01",
      listingId: "",
    });
  });

  it("clamps long ranges and ignores bad listing ids", () => {
    const query = parseAdminCalendarQuery(
      { from: "2026-12-01", to: "2027-12-01", listingId: "not-a-uuid" },
      NOW,
    );
    const days = buildCalendarDays(query.from, query.to);
    expect(days).toHaveLength(MAX_CALENDAR_RANGE_DAYS);
    expect(query.listingId).toBe("");
  });

  it("keeps valid listing filter and builds hrefs", () => {
    const query = parseAdminCalendarQuery(
      { from: "2026-12-01", to: "2027-01-01", listingId: UUID },
      NOW,
    );
    expect(query.listingId).toBe(UUID);
    expect(adminCalendarHref(query)).toBe(
      `/admin/calendar?from=2026-12-01&to=2027-01-01&listingId=${UUID}`,
    );
    expect(adminCalendarHref({ from: "", to: "", listingId: "" })).toBe(
      "/admin/calendar",
    );
  });

  it("rejects empty or >92 day ranges when resolved strictly", () => {
    expect(
      resolveCalendarRange(
        adminCalendarQuerySchema.parse({ from: "2026-12-10", to: "2026-12-10" }),
        NOW,
      ),
    ).toEqual({
      ok: false,
      fields: [{ path: "to", message: "End date must be after start date." }],
    });
    const tooLong = resolveCalendarRange({ from: "2026-12-01", to: "2027-06-01" }, NOW);
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(tooLong.fields[0]?.message).toContain("at most 92 days");
    }
    const ok = resolveCalendarRange({ from: "2026-12-01" }, NOW);
    expect(ok).toEqual({
      ok: true,
      value: { from: "2026-12-01", to: "2026-12-31", listingId: "" },
    });
  });
});

describe("bookings list query", () => {
  it("parses tolerantly, falling back on bad values", () => {
    const query = parseAdminBookingQuery({
      status: "confirmed",
      paymentStatus: "bogus",
      listingId: "bad",
      from: "2026-12-10",
      to: "2026-12-01",
      sort: "nope",
      page: "3",
      q: "  Priya ",
    });
    expect(query).toEqual({
      status: "CONFIRMED",
      paymentStatus: "ALL",
      listingId: "",
      from: "2026-12-10",
      to: "",
      q: "Priya",
      sort: "created_desc",
      page: 3,
    });
  });

  it("strict schema validates dates, uuid and page", () => {
    const parsed = adminBookingQuerySchema.parse({
      listingId: UUID,
      from: "2026-12-01",
      to: "2026-12-31",
      page: "2",
    });
    expect(parsed.page).toBe(2);
    expect(parsed.sort).toBe("created_desc");
    expect(
      adminBookingQuerySchema.safeParse({ from: "2026-12-10", to: "2026-12-01" })
        .success,
    ).toBe(false);
    expect(adminBookingQuerySchema.safeParse({ listingId: "nope" }).success).toBe(
      false,
    );
    expect(adminBookingQuerySchema.safeParse({ page: "0" }).success).toBe(false);
  });

  it("collects only non-empty known params from a URLSearchParams", () => {
    const params = new URLSearchParams(
      "status=PENDING&q=&unknown=1&page=2&sort=total_asc",
    );
    expect(adminBookingParamsToObject(params)).toEqual({
      status: "PENDING",
      sort: "total_asc",
      page: "2",
    });
  });

  it("builds clean hrefs omitting defaults", () => {
    const defaults = adminBookingQuerySchema.parse({});
    expect(adminBookingsHref(defaults)).toBe("/admin/bookings");
    expect(
      adminBookingsHref({
        ...defaults,
        status: "CANCELLED",
        listingId: UUID,
        q: "priya",
        sort: "checkin_asc",
        page: 2,
      }),
    ).toBe(
      `/admin/bookings?status=CANCELLED&listingId=${UUID}&q=priya&sort=checkin_asc&page=2`,
    );
  });
});

describe("booking mutation schemas", () => {
  it("normalizes a manual booking payload", () => {
    const parsed = manualBookingSchema.parse({
      listingId: UUID,
      guest: {
        name: "  Priya Sharma ",
        email: " Priya@Example.COM ",
        phone: "98765 43210",
      },
      checkIn: "2027-01-10",
      checkOut: "2027-01-13",
      adults: "2",
      children: 1,
      notes: "  Late arrival  ",
    });
    expect(parsed.guest).toEqual({
      name: "Priya Sharma",
      email: "priya@example.com",
      phone: "+919876543210",
    });
    expect(parsed.adults).toBe(2);
    expect(parsed.children).toBe(1);
    expect(parsed.infants).toBe(0);
    expect(parsed.notes).toBe("Late arrival");
  });

  it("rejects bad manual booking payloads with field paths", () => {
    const result = manualBookingSchema.safeParse({
      listingId: "nope",
      guest: { name: "P", email: "not-an-email", phone: "12345" },
      checkIn: "2027-01-10",
      checkOut: "2027-01-10",
      adults: 0,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toContain("listingId");
      expect(paths).toContain("guest.name");
      expect(paths).toContain("guest.email");
      expect(paths).toContain("guest.phone");
      expect(paths).toContain("adults");
    }
    const stay = manualBookingSchema.safeParse({
      listingId: UUID,
      guest: {
        name: "Priya Sharma",
        email: "priya@example.com",
        phone: "9876543210",
      },
      checkIn: "2027-01-10",
      checkOut: "2027-01-10",
      adults: 2,
    });
    expect(stay.success).toBe(false);
    if (!stay.success) {
      expect(stay.error.issues.map((issue) => issue.path.join("."))).toContain(
        "checkOut",
      );
    }
  });

  it("requires both stay dates when rescheduling", () => {
    expect(adminBookingUpdateSchema.safeParse({ checkIn: "2027-01-10" }).success).toBe(
      false,
    );
    const ok = adminBookingUpdateSchema.parse({
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
    });
    expect(ok.checkIn).toBe("2027-01-10");
    expect(
      adminBookingUpdateSchema.safeParse({
        checkIn: "2027-01-12",
        checkOut: "2027-01-10",
      }).success,
    ).toBe(false);
    expect(adminBookingUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("normalizes notes and status updates", () => {
    expect(adminBookingUpdateSchema.parse({ notes: "   " })).toEqual({
      notes: null,
    });
    expect(adminBookingUpdateSchema.parse({ status: "COMPLETED" })).toEqual({
      notes: undefined,
      status: "COMPLETED",
      checkIn: undefined,
      checkOut: undefined,
    });
    expect(adminBookingUpdateSchema.safeParse({ status: "PENDING" }).success).toBe(
      false,
    );
  });

  it("validates cancellation reason and refund default", () => {
    expect(adminBookingCancelSchema.safeParse({ reason: " " }).success).toBe(false);
    const parsed = adminBookingCancelSchema.parse({
      reason: "  Guest requested change  ",
    });
    expect(parsed).toEqual({ reason: "Guest requested change", refund: false });
  });

  it("validates listing blocks and caps their length", () => {
    const parsed = placeBlockSchema.parse({
      startDate: "2027-01-10",
      endDate: "2027-01-12",
      reason: "MAINTENANCE",
      note: "  Painting  ",
    });
    expect(parsed).toEqual({
      startDate: "2027-01-10",
      endDate: "2027-01-12",
      reason: "MAINTENANCE",
      note: "Painting",
    });
    expect(
      placeBlockSchema.parse({
        startDate: "2027-01-10",
        endDate: "2027-01-11",
      }),
    ).toMatchObject({ reason: "BLOCK", note: null });
    expect(
      placeBlockSchema.safeParse({
        startDate: "2027-01-10",
        endDate: "2027-01-10",
      }).success,
    ).toBe(false);
    expect(
      placeBlockSchema.safeParse({
        startDate: "2027-01-01",
        endDate: "2027-06-01",
      }).success,
    ).toBe(false);
  });
});
