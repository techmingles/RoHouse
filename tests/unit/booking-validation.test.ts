import { describe, expect, it } from "vitest";
import {
  BOOKING_REFERENCE_RE,
  cancelBookingSchema,
  createBookingSchema,
  lookupEmailSchema,
  normalizeReference,
  priceQuoteSchema,
  verifyPaymentSchema,
} from "@/lib/validation/bookings";

const validBooking = {
  listingId: "listing-1",
  checkIn: "2027-01-10",
  checkOut: "2027-01-15",
  adults: 2,
  children: 0,
  infants: 0,
  guest: {
    name: "  Ananya Sharma ",
    email: " Ananya@Example.COM ",
    phone: "98765 43210",
  },
  acceptPolicy: true,
};

describe("createBookingSchema", () => {
  it("accepts a valid booking and normalizes guest fields", () => {
    const parsed = createBookingSchema.parse(validBooking);
    expect(parsed.guest.name).toBe("Ananya Sharma");
    expect(parsed.guest.email).toBe("ananya@example.com");
    expect(parsed.guest.phone).toBe("+919876543210");
    expect(parsed.notes).toBeUndefined();
    expect(parsed.acceptPolicy).toBe(true);
  });

  it("normalizes +91 / 0-prefixed phones and keeps notes", () => {
    const parsed = createBookingSchema.parse({
      ...validBooking,
      guest: { ...validBooking.guest, phone: "+91 98765-43210" },
      notes: "  Late arrival  ",
    });
    expect(parsed.guest.phone).toBe("+919876543210");
    expect(parsed.notes).toBe("Late arrival");
  });

  it("coerces numeric strings for guest counts and defaults children/infants", () => {
    const parsed = createBookingSchema.parse({
      ...validBooking,
      adults: "3",
      children: undefined,
      infants: undefined,
    });
    expect(parsed.adults).toBe(3);
    expect(parsed.children).toBe(0);
    expect(parsed.infants).toBe(0);
  });

  it("rejects an invalid Indian mobile number", () => {
    const result = createBookingSchema.safeParse({
      ...validBooking,
      guest: { ...validBooking.guest, phone: "5876543210" },
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.map((i) => i.path.join("."))).toContain("guest.phone");
  });

  it("requires the policy checkbox to be accepted", () => {
    const result = createBookingSchema.safeParse({
      ...validBooking,
      acceptPolicy: false,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0]?.path).toEqual(["acceptPolicy"]);
  });

  it("rejects bad emails, short names and overlong notes", () => {
    expect(
      createBookingSchema.safeParse({
        ...validBooking,
        guest: { ...validBooking.guest, email: "not-an-email" },
      }).success,
    ).toBe(false);
    expect(
      createBookingSchema.safeParse({
        ...validBooking,
        guest: { ...validBooking.guest, name: "A" },
      }).success,
    ).toBe(false);
    expect(
      createBookingSchema.safeParse({ ...validBooking, notes: "x".repeat(1001) })
        .success,
    ).toBe(false);
  });

  it("rejects check-out on or before check-in", () => {
    for (const checkOut of ["2027-01-10", "2027-01-09"]) {
      const result = createBookingSchema.safeParse({ ...validBooking, checkOut });
      expect(result.success).toBe(false);
      if (result.success) continue;
      expect(result.error.issues[0]?.path).toEqual(["checkOut"]);
      expect(result.error.issues[0]?.message).toBe("Check-out must be after check-in.");
    }
  });

  it("rejects impossible dates and stays over 365 nights", () => {
    expect(
      createBookingSchema.safeParse({ ...validBooking, checkIn: "2027-02-30" }).success,
    ).toBe(false);
    expect(
      createBookingSchema.safeParse({
        ...validBooking,
        checkIn: "2027-01-01",
        checkOut: "2028-01-02",
      }).success,
    ).toBe(false);
  });

  it("requires a listing id", () => {
    expect(
      createBookingSchema.safeParse({ ...validBooking, listingId: "  " }).success,
    ).toBe(false);
  });
});

describe("priceQuoteSchema", () => {
  it("defaults optional counts and coerces strings", () => {
    const parsed = priceQuoteSchema.parse({
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      adults: "2",
    });
    expect(parsed).toEqual({
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      adults: 2,
      children: 0,
      infants: 0,
    });
  });

  it("requires adults of at least 1 and a positive range", () => {
    expect(
      priceQuoteSchema.safeParse({
        checkIn: "2027-01-10",
        checkOut: "2027-01-12",
        adults: 0,
      }).success,
    ).toBe(false);
    expect(
      priceQuoteSchema.safeParse({
        checkIn: "2027-01-12",
        checkOut: "2027-01-10",
        adults: 2,
      }).success,
    ).toBe(false);
  });
});

describe("verifyPaymentSchema", () => {
  it("requires all four payment fields", () => {
    expect(
      verifyPaymentSchema.safeParse({
        bookingReference: "RH-AB12CD",
        razorpayOrderId: "order_test_1",
        razorpayPaymentId: "pay_test_1",
        razorpaySignature: "abc123",
      }).success,
    ).toBe(true);
    expect(
      verifyPaymentSchema.safeParse({
        bookingReference: "RH-AB12CD",
        razorpayOrderId: "order_test_1",
        razorpayPaymentId: "",
        razorpaySignature: "abc123",
      }).success,
    ).toBe(false);
  });
});

describe("cancel / lookup schemas + references", () => {
  it("treats a missing cancel body as no reason", () => {
    expect(cancelBookingSchema.parse(undefined)).toEqual({});
    expect(cancelBookingSchema.parse({ reason: " Plans changed " })).toEqual({
      reason: "Plans changed",
    });
    expect(cancelBookingSchema.safeParse({ reason: "x".repeat(301) }).success).toBe(
      false,
    );
  });

  it("normalizes lookup emails and rejects invalid ones", () => {
    expect(lookupEmailSchema.parse(" Guest@Example.COM ")).toBe("guest@example.com");
    expect(lookupEmailSchema.safeParse("nope").success).toBe(false);
  });

  it("normalizes booking references and validates their format", () => {
    expect(normalizeReference(" rh-ab12cd ")).toBe("RH-AB12CD");
    expect(BOOKING_REFERENCE_RE.test("RH-AB12CD")).toBe(true);
    expect(BOOKING_REFERENCE_RE.test("RH-AB12C")).toBe(false);
    expect(BOOKING_REFERENCE_RE.test("AB-AB12CD")).toBe(false);
  });
});
