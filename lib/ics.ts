/**
 * Minimal iCalendar (RFC 5545) builder for confirmed-stay downloads.
 * Pure string math — no dependencies, unit tested.
 */

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** Fold content lines at 75 octets (RFC 5545 §3.1) using CRLF + space. */
function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let rest = line;
  let first = true;
  while (rest.length > 0) {
    const size = first ? 75 : 74;
    parts.push((first ? "" : " ") + rest.slice(0, size));
    rest = rest.slice(size);
    first = false;
  }
  return parts.join("\r\n");
}

/** "2027-06-12" + "13:00" → "20270612T130000" (floating local time with TZID). */
function icsLocalDateTime(isoDate: string, time: string): string {
  const date = isoDate.replace(/-/g, "");
  const [hour = "13", minute = "00"] = time.split(":");
  const hh = hour.padStart(2, "0");
  const mm = minute.padStart(2, "0");
  return `${date}T${hh}${mm}00`;
}

/** UTC timestamp in ICS basic format: YYYYMMDDTHHMMSSZ. */
function icsUtcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export type BookingIcsInput = {
  bookingId: string;
  reference: string;
  title: string;
  location: string;
  description?: string;
  checkIn: string;
  checkOut: string;
  checkInTime: string;
  checkOutTime: string;
  /** Public confirmation page URL. */
  url: string;
  /** Event creation timestamp (defaults to now). */
  now?: Date;
};

export function buildBookingIcs(input: BookingIcsInput): string {
  const stamp = icsUtcStamp(input.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RoHouse//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.bookingId}@rohouse.in`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Asia/Kolkata:${icsLocalDateTime(input.checkIn, input.checkInTime)}`,
    `DTEND;TZID=Asia/Kolkata:${icsLocalDateTime(input.checkOut, input.checkOutTime)}`,
    `SUMMARY:${escapeIcsText(`Stay at ${input.title}`)}`,
    `LOCATION:${escapeIcsText(input.location)}`,
    ...(input.description ? [`DESCRIPTION:${escapeIcsText(input.description)}`] : []),
    `URL:${input.url}`,
    `X-ROHOUSE-REFERENCE:${input.reference}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export type ListingCalendarEvent = {
  /** Stable id (booking id or block id) used in the event UID. */
  id: string;
  type: "BOOKING" | "BLOCK";
  /** First night (YYYY-MM-DD) */
  startDate: string;
  /** Check-out / end date (YYYY-MM-DD), exclusive per RFC 5545 all-day events. */
  endDate: string;
  summary: string;
  description?: string;
  /** Booking reference (present on bookings). */
  reference?: string;
  /** BOOKING: PENDING → TENTATIVE, CONFIRMED → CONFIRMED. Blocks → CONFIRMED. */
  tentative?: boolean;
};

function icsDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

/**
 * Whole-listing availability feed: active bookings (all-day, tentative for
 * pending holds) + blocked date ranges. Importable into any calendar app.
 */
export function buildListingCalendarIcs(input: {
  listingId: string;
  listingTitle: string;
  events: readonly ListingCalendarEvent[];
  now?: Date;
}): string {
  const stamp = icsUtcStamp(input.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RoHouse//Listing Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(`RoHouse — ${input.listingTitle}`)}`,
    `X-WR-TIMEZONE:Asia/Kolkata`,
  ];
  for (const event of input.events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.id}@rohouse.in`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(event.startDate)}`,
      `DTEND;VALUE=DATE:${icsDate(event.endDate)}`,
      `SUMMARY:${escapeIcsText(event.summary)}`,
      ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
      `STATUS:${event.tentative ? "TENTATIVE" : "CONFIRMED"}`,
      `X-ROHOUSE-TYPE:${event.type}`,
      ...(event.reference ? [`X-ROHOUSE-REFERENCE:${event.reference}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
