import { describe, expect, it } from "vitest";
import { buildBookingIcs, buildListingCalendarIcs } from "@/lib/ics";

const BASE_INPUT = {
  bookingId: "cm4bookingid123",
  reference: "RH-AB12CD",
  title: "Beach Villa, Goa",
  location: "Assagao, Goa, India",
  description: "Booking RH-AB12CD · 12–17 Jun 2027 · 5 nights · Total ₹17,434",
  checkIn: "2027-06-12",
  checkOut: "2027-06-17",
  checkInTime: "13:00",
  checkOutTime: "11:00",
  url: "https://rohouse.in/booking/RH-AB12CD",
  now: new Date("2026-12-21T10:00:00.000Z"),
};

describe("buildBookingIcs", () => {
  const ics = buildBookingIcs(BASE_INPUT);
  const lines = ics.split("\r\n");

  it("builds a valid VCALENDAR/VEVENT envelope with CRLF line endings", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("PRODID:-//RoHouse//Booking//EN");
    expect(lines).toContain("BEGIN:VEVENT");
    expect(lines).toContain("END:VEVENT");
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(1);
    // No bare LF line endings.
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("writes IST wall-clock times with TZID and a UTC DTSTAMP", () => {
    expect(lines).toContain("DTSTART;TZID=Asia/Kolkata:20270612T130000");
    expect(lines).toContain("DTEND;TZID=Asia/Kolkata:20270617T110000");
    expect(lines).toContain("DTSTAMP:20261221T100000Z");
    expect(lines).toContain("UID:cm4bookingid123@rohouse.in");
    expect(lines).toContain("URL:https://rohouse.in/booking/RH-AB12CD");
    expect(lines).toContain("X-ROHOUSE-REFERENCE:RH-AB12CD");
  });

  it("escapes commas, semicolons and newlines in text fields", () => {
    expect(lines).toContain("SUMMARY:Stay at Beach Villa\\, Goa");
    expect(lines).toContain("LOCATION:Assagao\\, Goa\\, India");
    const escaped = buildBookingIcs({
      ...BASE_INPUT,
      title: "A; B\\C",
      description: "line one\nline two, three; four",
    });
    expect(escaped).toContain("SUMMARY:Stay at A\\; B\\\\C");
    expect(escaped).toContain("DESCRIPTION:line one\\nline two\\, three\\; four");
  });

  it("folds content lines longer than 75 characters and unfolds cleanly", () => {
    const longDescription = "A".repeat(200);
    const folded = buildBookingIcs({ ...BASE_INPUT, description: longDescription });
    const rawLines = folded.split("\r\n");
    for (const line of rawLines) {
      expect(line.length).toBeLessThanOrEqual(75);
    }
    // Unfolding drops CRLF + single space and restores the full description.
    const unfolded = folded.replace(/\r\n /g, "");
    expect(unfolded).toContain(`DESCRIPTION:${longDescription}`);
  });

  it("omits DESCRIPTION when none is supplied and defaults now", () => {
    const {
      bookingId,
      reference,
      title,
      location,
      checkIn,
      checkOut,
      checkInTime,
      checkOutTime,
      url,
    } = BASE_INPUT;
    const result = buildBookingIcs({
      bookingId,
      reference,
      title,
      location,
      checkIn,
      checkOut,
      checkInTime,
      checkOutTime,
      url,
    });
    expect(result).not.toContain("DESCRIPTION:");
    expect(result).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
  });
});

describe("buildListingCalendarIcs", () => {
  const ics = buildListingCalendarIcs({
    listingId: "listing-1",
    listingTitle: "Sunset Villa, Goa",
    now: new Date("2026-12-24T10:00:00.000Z"),
    events: [
      {
        id: "booking-1",
        type: "BOOKING",
        startDate: "2027-01-10",
        endDate: "2027-01-13",
        summary: "Booking RH-ABC123 — Priya Sharma",
        description: "3 nights · Confirmed",
        reference: "RH-ABC123",
      },
      {
        id: "booking-2",
        type: "BOOKING",
        startDate: "2027-01-20",
        endDate: "2027-01-22",
        summary: "Pending hold RH-PEND01",
        reference: "RH-PEND01",
        tentative: true,
      },
      {
        id: "block-1",
        type: "BLOCK",
        startDate: "2027-02-01",
        endDate: "2027-02-04",
        summary: "Blocked — Maintenance",
        description: "Painting and repairs",
      },
    ],
  });
  const lines = ics.split("\r\n");

  it("builds an all-day VCALENDAR with IST timezone metadata", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(lines).toContain("PRODID:-//RoHouse//Listing Calendar//EN");
    expect(lines).toContain("X-WR-TIMEZONE:Asia/Kolkata");
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(3);
    expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(3);
  });

  it("writes VALUE=DATE events with exclusive end dates", () => {
    expect(lines).toContain("DTSTART;VALUE=DATE:20270110");
    expect(lines).toContain("DTEND;VALUE=DATE:20270113");
    expect(lines).toContain("DTSTART;VALUE=DATE:20270201");
    expect(lines).toContain("DTEND;VALUE=DATE:20270204");
    expect(lines).toContain("DTSTAMP:20261224T100000Z");
    expect(lines).toContain("X-WR-CALNAME:RoHouse — Sunset Villa\\, Goa");
  });

  it("marks pending holds tentative and carries type/reference metadata", () => {
    expect(lines).toContain("UID:booking-1@rohouse.in");
    expect(lines).toContain("X-ROHOUSE-TYPE:BOOKING");
    expect(lines).toContain("X-ROHOUSE-REFERENCE:RH-ABC123");
    expect(lines).toContain("SUMMARY:Booking RH-ABC123 — Priya Sharma");
    expect(lines).toContain("DESCRIPTION:3 nights · Confirmed");
    // Confirmed booking + block -> CONFIRMED; pending hold -> TENTATIVE.
    expect(lines.filter((line) => line === "STATUS:CONFIRMED")).toHaveLength(2);
    expect(lines.filter((line) => line === "STATUS:TENTATIVE")).toHaveLength(1);
    expect(lines).toContain("X-ROHOUSE-TYPE:BLOCK");
    expect(lines).toContain("SUMMARY:Blocked — Maintenance");
    // Blocks have no reference line.
    const blockStart = lines.indexOf("X-ROHOUSE-TYPE:BLOCK");
    expect(lines.slice(blockStart - 2, blockStart + 2)).toEqual([
      "DESCRIPTION:Painting and repairs",
      "STATUS:CONFIRMED",
      "X-ROHOUSE-TYPE:BLOCK",
      "END:VEVENT",
    ]);
    expect(lines.indexOf("X-ROHOUSE-REFERENCE:RH-ABC123")).toBeLessThan(blockStart);
  });

  it("handles an empty event list and folds long lines", () => {
    const empty = buildListingCalendarIcs({
      listingId: "listing-1",
      listingTitle: "Empty",
      events: [],
      now: new Date("2026-12-24T10:00:00.000Z"),
    });
    expect(empty).not.toContain("BEGIN:VEVENT");
    expect(empty).toContain("END:VCALENDAR\r\n");

    const long = buildListingCalendarIcs({
      listingId: "listing-1",
      listingTitle: "X".repeat(120),
      events: [],
      now: new Date("2026-12-24T10:00:00.000Z"),
    });
    for (const line of long.split("\r\n")) {
      expect(line.length).toBeLessThanOrEqual(75);
    }
  });
});
