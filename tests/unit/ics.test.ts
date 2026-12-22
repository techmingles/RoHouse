import { describe, expect, it } from "vitest";
import { buildBookingIcs } from "@/lib/ics";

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
