import { describe, expect, it, vi } from "vitest";

// Avoid instantiating the Prisma client in unit tests; tools only use injected fakes.
vi.mock("@/lib/db", () => ({ prisma: {} }));

import type { CancellationPolicyKey } from "@/lib/constants";
import {
  READ_ONLY_TOOL_NAMES,
  TOOL_SCHEMAS,
  executeAssistantTool,
  type AssistantToolContext,
  type AssistantToolDb,
} from "@/lib/ai/tools";

/** 2027-01-01 11:30 IST — "today" is 2027-01-01. */
const NOW = new Date("2027-01-01T06:00:00.000Z");
const FEES = { serviceFeePct: 12, taxPct: 0 };

type FakeListingRow = {
  id: string;
  slug: string;
  title: string;
  description: string;
  propertyType: string;
  status: string;
  city: string;
  region: string | null;
  neighborhood: string | null;
  addressLine: string | null;
  postalCode: string | null;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  checkInTime: string;
  checkOutTime: string;
  cancellationPolicy: string | null;
  ratingAvg: number | null;
  reviewCount: number;
  currency: string;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  isFeatured: boolean;
  amenities: Array<{ amenity: { key: string; label: string } }>;
  images: Array<{
    id?: string;
    url: string;
    alt?: string;
    isCover?: boolean;
    position?: number;
  }>;
  bookings: Array<{
    checkIn: Date;
    checkOut: Date;
    status: string;
    expiresAt: Date | null;
  }>;
  blocks: Array<{ startDate: Date; endDate: Date }>;
  overrides: Array<{ startDate: Date; endDate: Date; nightlyPricePaise: number }>;
};

type FakeBookingRow = {
  reference: string;
  guestId: string | null;
  guestEmail: string;
  status: string;
  paymentStatus: string;
  checkIn: Date;
  checkOut: Date;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  totalPaise: number;
  currency: string;
  listing: {
    slug: string;
    title: string;
    city: string;
    neighborhood: string | null;
    region: string | null;
    postalCode: string | null;
    addressLine: string | null;
    cancellationPolicy: string | null;
    checkInTime: string;
    checkOutTime: string;
  };
  guestPhone?: string;
  paymentId?: string;
  notes?: string;
  managerId?: string;
};

function makeListing(overrides: Partial<FakeListingRow> = {}): FakeListingRow {
  return {
    id: "listing-1",
    slug: "casa-bella",
    title: "Casa Bella",
    description:
      "A peaceful villa in Anjuna with a private pool and quick access to the beach.",
    propertyType: "VILLA",
    status: "PUBLISHED",
    city: "Goa",
    region: "North Goa",
    neighborhood: "Anjuna",
    addressLine: "House 12, Anjuna",
    postalCode: "403509",
    maxGuests: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 2,
    basePricePaise: 240000,
    cleaningFeePaise: 50000,
    extraGuestFeePaise: 75000,
    includedGuests: 2,
    minNights: 1,
    maxNights: 60,
    advanceNoticeDays: 0,
    checkInTime: "13:00",
    checkOutTime: "11:00",
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.8,
    reviewCount: 42,
    currency: "INR",
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 20,
    isFeatured: true,
    amenities: [
      { amenity: { key: "wifi", label: "Wi-Fi" } },
      { amenity: { key: "pool", label: "Private pool" } },
    ],
    images: [
      {
        id: "img-1",
        url: "https://cdn.example/casa.jpg",
        alt: "Villa",
        isCover: true,
        position: 0,
      },
    ],
    bookings: [],
    blocks: [],
    overrides: [],
    ...overrides,
  };
}

function makeBooking(overrides: Partial<FakeBookingRow> = {}): FakeBookingRow {
  return {
    reference: "RH-7F3K9Q",
    guestId: "user-1",
    guestEmail: "Guest@Example.com",
    status: "CONFIRMED",
    paymentStatus: "PAID",
    checkIn: new Date("2027-02-10T00:00:00.000Z"),
    checkOut: new Date("2027-02-13T00:00:00.000Z"),
    nights: 3,
    adults: 2,
    children: 0,
    infants: 0,
    totalPaise: 856400,
    currency: "INR",
    listing: {
      slug: "casa-bella",
      title: "Casa Bella",
      city: "Goa",
      neighborhood: "Anjuna",
      region: "North Goa",
      postalCode: "403509",
      addressLine: "House 12, Anjuna",
      cancellationPolicy: "MODERATE",
      checkInTime: "13:00",
      checkOutTime: "11:00",
    },
    guestPhone: "+91 98765 43210",
    paymentId: "pay_ABC12345",
    notes: "Internal manager note — do not expose",
    managerId: "mgr-1",
    ...overrides,
  };
}

function makeDb(
  options: {
    listings?: FakeListingRow[];
    bookings?: FakeBookingRow[];
  } = {},
): AssistantToolDb {
  const listings = options.listings ?? [];
  const bookings = options.bookings ?? [];

  return {
    booking: {
      findUnique: async ({ where }: { where: { reference: string } }) =>
        bookings.find((row) => row.reference === where.reference) ?? null,
    },
    listing: {
      findFirst: async ({ where }: { where: { slug?: string; status?: string } }) =>
        listings.find(
          (row) =>
            (where.slug === undefined || row.slug === where.slug) &&
            (where.status === undefined || row.status === where.status),
        ) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        let rows = listings.filter((row) => row.status === where.status);
        const and = Array.isArray(where.AND)
          ? (where.AND as Array<Record<string, unknown>>)
          : [];
        for (const clause of and) {
          if (Array.isArray(clause.OR)) {
            const terms = clause.OR as Array<Record<string, { contains?: string }>>;
            rows = rows.filter((row) =>
              terms.some((term) => {
                const entry = Object.entries(term)[0];
                if (!entry) return false;
                const [field, condition] = entry;
                const value = (row as Record<string, unknown>)[field];
                return (
                  typeof value === "string" &&
                  typeof condition.contains === "string" &&
                  value.toLowerCase().includes(condition.contains.toLowerCase())
                );
              }),
            );
          }
          if (clause.propertyType && typeof clause.propertyType === "object") {
            const values = (clause.propertyType as { in?: string[] }).in;
            if (Array.isArray(values)) {
              rows = rows.filter((row) => values.includes(row.propertyType));
            }
          }
          if (clause.basePricePaise && typeof clause.basePricePaise === "object") {
            const lte = (clause.basePricePaise as { lte?: number }).lte;
            if (typeof lte === "number") {
              rows = rows.filter((row) => row.basePricePaise <= lte);
            }
          }
          if (clause.maxGuests && typeof clause.maxGuests === "object") {
            const gte = (clause.maxGuests as { gte?: number }).gte;
            if (typeof gte === "number") {
              rows = rows.filter((row) => row.maxGuests >= gte);
            }
          }
          if (clause.amenities && typeof clause.amenities === "object") {
            const some = (
              clause.amenities as {
                some?: { amenity?: { key?: string } };
              }
            ).some;
            const key = some?.amenity?.key;
            if (key) {
              rows = rows.filter((row) =>
                row.amenities.some((link) => link.amenity.key === key),
              );
            }
          }
        }
        return rows;
      },
    },
  } as unknown as AssistantToolDb;
}

function ctx(overrides: Partial<AssistantToolContext> = {}): AssistantToolContext {
  return {
    now: NOW,
    getFees: async () => FEES,
    getDefaultPolicy: async (): Promise<CancellationPolicyKey> => "FLEXIBLE",
    ...overrides,
  };
}

function bookingRow(overrides: {
  checkIn: string;
  checkOut: string;
  status?: string;
  expiresAt?: Date | null;
}): FakeListingRow["bookings"][number] {
  return {
    checkIn: new Date(`${overrides.checkIn}T00:00:00.000Z`),
    checkOut: new Date(`${overrides.checkOut}T00:00:00.000Z`),
    status: overrides.status ?? "CONFIRMED",
    expiresAt: overrides.expiresAt ?? null,
  };
}

describe("tool registry", () => {
  it("exposes exactly the six read-only tools", () => {
    expect(TOOL_SCHEMAS.map((tool) => tool.name)).toEqual([...READ_ONLY_TOOL_NAMES]);
    expect([...READ_ONLY_TOOL_NAMES]).toEqual([
      "lookupBooking",
      "getListing",
      "searchListings",
      "checkAvailability",
      "quotePrice",
      "getCancellationPolicy",
    ]);
  });

  it("rejects unknown and write-style tool names", async () => {
    expect(await executeAssistantTool("cancelBooking", {}, ctx())).toBeNull();
    expect(await executeAssistantTool("deleteBooking", {}, ctx())).toBeNull();
    expect(await executeAssistantTool("lookupbooking", {}, ctx())).toBeNull();
    expect(await executeAssistantTool("", {}, ctx())).toBeNull();
  });
});

describe("lookupBooking identity and redaction", () => {
  const db = makeDb({ bookings: [makeBooking()] });

  it("returns booking summary for a matching email (case-insensitive)", async () => {
    const outcome = await executeAssistantTool(
      "lookupBooking",
      { reference: "rh-7f3k9q", email: "GUEST@example.COM" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.needsEmailFor).toBeUndefined();
    expect(outcome?.link).toEqual({
      label: "View booking",
      href: "/booking/RH-7F3K9Q",
    });
    expect(outcome?.result).toMatchObject({
      found: true,
      reference: "RH-7F3K9Q",
      status: "CONFIRMED",
      paymentStatus: "PAID",
      checkIn: "2027-02-10",
      checkOut: "2027-02-13",
      nights: 3,
      guests: { adults: 2, children: 0, infants: 0 },
      totalPaise: 856400,
      totalFormatted: "₹8,564",
      currency: "INR",
      checkInTime: "13:00",
      checkOutTime: "11:00",
      addressLine: "House 12, Anjuna, Anjuna, Goa, North Goa, 403509",
    });
    expect(JSON.stringify(outcome)).not.toContain("98765 43210");
    expect(JSON.stringify(outcome)).not.toContain("pay_ABC12345");
    expect(JSON.stringify(outcome)).not.toContain("Internal manager note");
    expect(JSON.stringify(outcome)).not.toContain("mgr-1");
    expect(JSON.stringify(outcome)).not.toContain("guest@example.com");
  });

  it("accepts the email supplied out-of-band via tool context", async () => {
    const outcome = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q" },
      ctx({ db, guestEmail: "guest@example.com" }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.link?.href).toBe("/booking/RH-7F3K9Q");
  });

  it("returns found:false with no data or link for a wrong email", async () => {
    const outcome = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q", email: "wrong@example.com" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(false);
    expect(outcome?.link).toBeUndefined();
    expect(outcome?.needsEmailFor).toBeUndefined();
    const serialized = JSON.stringify(outcome);
    expect(serialized).not.toContain("Casa Bella");
    expect(serialized).not.toContain("CONFIRMED");
    expect(serialized).not.toContain("856400");
  });

  it("asks for the email when neither email nor owner session is present", async () => {
    const outcome = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(false);
    expect(outcome?.needsEmailFor).toBe("RH-7F3K9Q");
    expect(outcome?.link).toBeUndefined();
    expect(outcome?.result).toMatchObject({ found: false, needsEmail: true });
    expect(JSON.stringify(outcome)).not.toContain("Casa Bella");
  });

  it("allows the signed-in owner and rejects a non-owner session", async () => {
    const owner = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q" },
      ctx({ db, guestId: "user-1" }),
    );
    expect(owner?.found).toBe(true);

    const nonOwner = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q" },
      ctx({ db, guestId: "user-2" }),
    );
    expect(nonOwner?.found).toBe(false);
    expect(nonOwner?.link).toBeUndefined();
    expect(JSON.stringify(nonOwner)).not.toContain("Casa Bella");
  });

  it("keeps signed-in owner access even when a different email is included", async () => {
    const outcome = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q", email: "wrong@example.com" },
      ctx({ db, guestId: "user-1" }),
    );
    expect(outcome?.found).toBe(true);
  });

  it("only reveals the full address for CONFIRMED bookings", async () => {
    const pendingDb = makeDb({
      bookings: [makeBooking({ status: "PENDING", paymentStatus: "PENDING" })],
    });
    const outcome = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-7F3K9Q", email: "guest@example.com" },
      ctx({ db: pendingDb }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.result.status).toBe("PENDING");
    expect(outcome?.result.addressLine).toBeUndefined();
    expect(JSON.stringify(outcome)).not.toContain("House 12");
  });

  it("handles unknown references and invalid reference formats safely", async () => {
    const missing = await executeAssistantTool(
      "lookupBooking",
      { reference: "RH-AAAAAA", email: "guest@example.com" },
      ctx({ db }),
    );
    expect(missing?.found).toBe(false);
    expect(missing?.link).toBeUndefined();

    const invalid = await executeAssistantTool(
      "lookupBooking",
      { reference: "not-a-ref", email: "guest@example.com" },
      ctx({ db }),
    );
    expect(invalid?.found).toBe(false);
    expect(invalid?.result).toEqual({ found: false });
  });
});

describe("getListing", () => {
  it("returns public details for a published listing only", async () => {
    const published = makeListing();
    const draft = makeListing({
      id: "listing-2",
      slug: "secret-draft",
      title: "Secret Draft",
      status: "DRAFT",
    });
    const db = makeDb({ listings: [published, draft] });

    const outcome = await executeAssistantTool(
      "getListing",
      { slug: "casa-bella" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.source).toBe("listing");
    expect(outcome?.link).toEqual({
      label: "Open listing",
      href: "/listings/casa-bella",
    });
    expect(outcome?.result).toMatchObject({
      found: true,
      slug: "casa-bella",
      title: "Casa Bella",
      city: "Goa",
      region: "North Goa",
      neighborhood: "Anjuna",
      basePricePaise: 240000,
      basePriceFormatted: "₹2,400",
      cleaningFeePaise: 50000,
      extraGuestFeePaise: 75000,
      includedGuests: 2,
      cancellationPolicy: "MODERATE",
      rating: 4.8,
      reviewCount: 42,
      capacity: { maxGuests: 4, bedrooms: 2, beds: 2, bathrooms: 2 },
      imageCount: 1,
    });
    expect(outcome?.result.amenities).toEqual([
      { key: "wifi", label: "Wi-Fi" },
      { key: "pool", label: "Private pool" },
    ]);
    // Exact address stays private on the public listing tool.
    expect(JSON.stringify(outcome?.result)).not.toContain("House 12");
    expect(JSON.stringify(outcome?.result)).not.toContain("403509");

    const hidden = await executeAssistantTool(
      "getListing",
      { slug: "secret-draft" },
      ctx({ db }),
    );
    expect(hidden?.found).toBe(false);
    expect(hidden?.link).toBeUndefined();
    expect(JSON.stringify(hidden)).not.toContain("Secret Draft");
  });

  it("returns found:false for invalid slugs and missing listings", async () => {
    const db = makeDb({ listings: [makeListing()] });
    expect(
      (await executeAssistantTool("getListing", { slug: "" }, ctx({ db })))?.found,
    ).toBe(false);
    expect(
      (await executeAssistantTool("getListing", { slug: "nope" }, ctx({ db })))?.found,
    ).toBe(false);
  });
});

describe("searchListings", () => {
  it("filters published listings by destination, guests, and date availability", async () => {
    const goaVilla = makeListing();
    const goaHut = makeListing({
      id: "listing-2",
      slug: "goa-hut",
      title: "Goa Beach Hut",
      basePricePaise: 90000,
      cleaningFeePaise: 20000,
      extraGuestFeePaise: 0,
      includedGuests: 2,
      maxGuests: 2,
      blocks: [
        {
          startDate: new Date("2027-01-11T00:00:00.000Z"),
          endDate: new Date("2027-01-13T00:00:00.000Z"),
        },
      ],
    });
    const mumbaiFlat = makeListing({
      id: "listing-3",
      slug: "mumbai-sea-flat",
      title: "Sea View Flat",
      city: "Mumbai",
      region: "Maharashtra",
      neighborhood: "Bandra",
      basePricePaise: 180000,
      maxGuests: 4,
    });
    const draftGoa = makeListing({
      id: "listing-4",
      slug: "draft-goa",
      title: "Draft Goa Home",
      status: "DRAFT",
    });
    const smallGoa = makeListing({
      id: "listing-5",
      slug: "small-goa",
      title: "Small Goa Studio",
      maxGuests: 1,
      propertyType: "STUDIO",
    });

    const db = makeDb({ listings: [goaVilla, goaHut, mumbaiFlat, draftGoa, smallGoa] });

    const outcome = await executeAssistantTool(
      "searchListings",
      {
        destination: "Goa",
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        guests: 2,
        limit: 5,
      },
      ctx({ db }),
    );

    expect(outcome?.found).toBe(true);
    expect(outcome?.source).toBe("search");
    expect(outcome?.result.totalMatches).toBe(1);
    expect(outcome?.result.listings).toEqual([
      expect.objectContaining({
        slug: "casa-bella",
        title: "Casa Bella",
        basePricePaise: 240000,
        basePriceFormatted: "₹2,400",
        totalPaise: 856400,
        totalFormatted: "₹8,564",
        coverImage: "https://cdn.example/casa.jpg",
      }),
    ]);
    expect(outcome?.link).toEqual({
      label: "Open listing",
      href: "/listings/casa-bella",
    });
  });

  it("caps results at 8 and reports total matches, with a browse link", async () => {
    const listings = Array.from({ length: 10 }, (_, index) =>
      makeListing({
        id: `listing-${index}`,
        slug: `goa-stay-${index}`,
        title: `Goa Stay ${index}`,
        images: [],
      }),
    );
    const db = makeDb({ listings });

    const outcome = await executeAssistantTool(
      "searchListings",
      { destination: "Goa", guests: 2, limit: 8 },
      ctx({ db }),
    );
    expect(outcome?.result.totalMatches).toBe(10);
    expect(Array.isArray(outcome?.result.listings)).toBe(true);
    expect((outcome?.result.listings as unknown[]).length).toBe(8);
    expect(outcome?.link?.label).toBe("Browse stays");
    expect(outcome?.link?.href).toBe("/search?destination=Goa&adults=2");
  });

  it("returns no match result when nothing fits", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const outcome = await executeAssistantTool(
      "searchListings",
      { destination: "Manali" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(false);
    expect(outcome?.result).toEqual({ listings: [], totalMatches: 0 });
  });

  it("returns a structured error for invalid filters", async () => {
    const outcome = await executeAssistantTool(
      "searchListings",
      { guests: 0 },
      ctx({ db: makeDb() }),
    );
    expect(outcome?.found).toBeUndefined();
    expect(outcome?.result).toMatchObject({
      listings: [],
      totalMatches: 0,
      error: "Invalid search filters.",
    });
  });
});

describe("checkAvailability", () => {
  it("reports an available range with a deep link", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const outcome = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.result).toMatchObject({
      found: true,
      slug: "casa-bella",
      available: true,
      checkIn: "2027-01-10",
      checkOut: "2027-01-13",
      minNights: 1,
      maxNights: 60,
    });
    expect(outcome?.link).toEqual({
      label: "See availability",
      href: "/listings/casa-bella#availability",
    });
  });

  it("reports BOOKED with nearest alternative ranges", async () => {
    const db = makeDb({
      listings: [
        makeListing({
          bookings: [bookingRow({ checkIn: "2027-01-11", checkOut: "2027-01-13" })],
        }),
      ],
    });
    const outcome = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.result).toMatchObject({
      available: false,
      reason: "BOOKED",
    });
    const ranges = outcome?.result.nextAvailableRanges as Array<{
      checkIn: string;
      checkOut: string;
    }>;
    expect(Array.isArray(ranges)).toBe(true);
    expect(ranges.length).toBeGreaterThan(0);
    for (const range of ranges) {
      expect(range.checkIn).not.toBe("2027-01-10");
      expect(range.checkIn < "2027-01-11" || range.checkIn >= "2027-01-13").toBe(true);
    }
  });

  it("reports BLOCKED when a host block covers the range", async () => {
    const db = makeDb({
      listings: [
        makeListing({
          blocks: [
            {
              startDate: new Date("2027-01-12T00:00:00.000Z"),
              endDate: new Date("2027-01-14T00:00:00.000Z"),
            },
          ],
        }),
      ],
    });
    const outcome = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13" },
      ctx({ db }),
    );
    expect(outcome?.result).toMatchObject({ available: false, reason: "BLOCKED" });
  });

  it("enforces min-nights, invalid ranges, and unknown listings", async () => {
    const db = makeDb({ listings: [makeListing({ minNights: 2 })] });

    const tooShort = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-11" },
      ctx({ db }),
    );
    expect(tooShort?.result).toMatchObject({ available: false, reason: "MIN_NIGHTS" });
    expect(
      Array.isArray(tooShort?.result.nextAvailableRanges) &&
        (tooShort?.result.nextAvailableRanges as unknown[]).length > 0,
    ).toBe(true);

    const invalid = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "2027-01-13", checkOut: "2027-01-10" },
      ctx({ db }),
    );
    expect(invalid?.result).toMatchObject({
      available: false,
      reason: "INVALID_RANGE",
    });
    expect(invalid?.result.nextAvailableRanges).toBeUndefined();

    const badArg = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "not-a-date", checkOut: "2027-01-13" },
      ctx({ db }),
    );
    expect(badArg?.result).toMatchObject({ available: false, reason: "INVALID_RANGE" });

    const missing = await executeAssistantTool(
      "checkAvailability",
      { slug: "nope", checkIn: "2027-01-10", checkOut: "2027-01-13" },
      ctx({ db }),
    );
    expect(missing?.found).toBe(false);
    expect(missing?.result).toEqual({ found: false, available: false });

    const draftDb = makeDb({ listings: [makeListing({ status: "DRAFT" })] });
    const draft = await executeAssistantTool(
      "checkAvailability",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13" },
      ctx({ db: draftDb }),
    );
    expect(draft?.found).toBe(false);
  });
});

describe("quotePrice", () => {
  it("returns the exact 3-night quote for 2 adults (₹8,564)", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const outcome = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 2 },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.source).toBe("pricing");
    expect(outcome?.link).toEqual({
      label: "Open listing",
      href: "/listings/casa-bella",
    });
    expect(outcome?.result).toMatchObject({
      found: true,
      available: true,
      nights: 3,
      nightlyTotalPaise: 720000,
      discountPct: 0,
      discountPaise: 0,
      extraGuestFeePaise: 0,
      cleaningFeePaise: 50000,
      subtotalPaise: 720000,
      serviceFeePaise: 86400,
      taxPaise: 0,
      totalPaise: 856400,
      totalFormatted: "₹8,564",
      currency: "INR",
    });
  });

  it("adds the extra-guest fee for 4 adults (₹13,604)", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const outcome = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 4 },
      ctx({ db }),
    );
    expect(outcome?.result).toMatchObject({
      available: true,
      extraGuestFeePaise: 450000,
      nightlyTotalPaise: 720000,
      subtotalPaise: 1170000,
      serviceFeePaise: 140400,
      cleaningFeePaise: 50000,
      taxPaise: 0,
      totalPaise: 1360400,
      totalFormatted: "₹13,604",
    });
  });

  it("applies the weekly discount on a 7-night stay", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const outcome = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-17", adults: 2 },
      ctx({ db }),
    );
    expect(outcome?.result).toMatchObject({
      nights: 7,
      discountPct: 10,
      discountPaise: 168000,
      nightlyTotalPaise: 1512000,
      serviceFeePaise: 181440,
      totalPaise: 1743440,
      totalFormatted: "₹17,434",
    });
  });

  it("uses workspace fee and tax overrides from context", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const outcome = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 2 },
      ctx({ db, getFees: async () => ({ serviceFeePct: 10, taxPct: 5 }) }),
    );
    // subtotal 720,000; service 10% = 72,000; tax 5% of (720,000 + 50,000 + 72,000) = 42,100
    expect(outcome?.result).toMatchObject({
      serviceFeePaise: 72000,
      taxPaise: 42100,
      totalPaise: 884100,
      totalFormatted: "₹8,841",
    });
  });

  it("returns a structured unavailable result with alternatives for blocked dates", async () => {
    const db = makeDb({
      listings: [
        makeListing({
          blocks: [
            {
              startDate: new Date("2027-01-11T00:00:00.000Z"),
              endDate: new Date("2027-01-13T00:00:00.000Z"),
            },
          ],
        }),
      ],
    });
    const outcome = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 2 },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.result).toMatchObject({
      found: true,
      available: false,
      reason: "BLOCKED",
      message: "Those dates aren't available. Try different dates.",
    });
    const alternatives = outcome?.result.alternatives as Array<{
      checkIn: string;
      checkOut: string;
      nights: number;
      totalPaise: number;
      totalFormatted: string;
    }>;
    expect(Array.isArray(alternatives)).toBe(true);
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives[0]).toMatchObject({
      nights: 3,
      totalPaise: 856400,
      totalFormatted: "₹8,564",
    });
  });

  it("rejects too many guests and unknown listings", async () => {
    const db = makeDb({ listings: [makeListing()] });
    const tooMany = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 5 },
      ctx({ db }),
    );
    expect(tooMany?.result).toMatchObject({
      found: true,
      available: false,
      reason: "MAX_GUESTS",
    });
    expect(tooMany?.result.alternatives).toBeUndefined();

    const missing = await executeAssistantTool(
      "quotePrice",
      { slug: "nope", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 2 },
      ctx({ db }),
    );
    expect(missing?.found).toBe(false);
    expect(missing?.result).toEqual({ found: false });

    const badArgs = await executeAssistantTool(
      "quotePrice",
      { slug: "casa-bella", checkIn: "2027-01-10", checkOut: "2027-01-13", adults: 0 },
      ctx({ db }),
    );
    expect(badArgs?.result).toMatchObject({
      found: false,
      available: false,
      reason: "INVALID_RANGE",
    });
  });
});

describe("getCancellationPolicy", () => {
  it("uses the listing policy override", async () => {
    const db = makeDb({ listings: [makeListing({ cancellationPolicy: "MODERATE" })] });
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      { slug: "casa-bella" },
      ctx({ db, getDefaultPolicy: async () => "FLEXIBLE" }),
    );
    expect(outcome?.found).toBe(true);
    expect(outcome?.source).toBe("policy");
    expect(outcome?.result).toMatchObject({
      found: true,
      policy: "MODERATE",
      label: "Moderate",
      checkInTime: "13:00",
      checkOutTime: "11:00",
    });
    expect(outcome?.result.summary).toContain("Full refund up to 5 days");
    expect(outcome?.result.refundNowIfCancelled).toBeUndefined();
    expect(outcome?.link).toEqual({
      label: "Open listing",
      href: "/listings/casa-bella",
    });
  });

  it("falls back to the workspace default policy when the listing has none", async () => {
    const db = makeDb({ listings: [makeListing({ cancellationPolicy: null })] });
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      { slug: "casa-bella" },
      ctx({ db, getDefaultPolicy: async () => "STRICT" }),
    );
    expect(outcome?.result).toMatchObject({ policy: "STRICT", label: "Strict" });
  });

  it("computes a 100% refund and amount under MODERATE outside 5 days", async () => {
    const db = makeDb({ listings: [makeListing({ cancellationPolicy: "MODERATE" })] });
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      {
        slug: "casa-bella",
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
      },
      ctx({ db }),
    );
    expect(outcome?.result.refundNowIfCancelled).toMatchObject({
      eligible: true,
      refundPct: 100,
      refundPaise: 856400,
      refundFormatted: "₹8,564",
    });
    expect(
      (outcome?.result.refundNowIfCancelled as { message: string }).message,
    ).toContain("full refund");
  });

  it("computes a 50% refund inside the moderate window", async () => {
    const db = makeDb({ listings: [makeListing({ cancellationPolicy: "MODERATE" })] });
    // 2027-01-08 11:30 IST → check-in 2027-01-10 13:00 IST = 49.5 hours before.
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      {
        slug: "casa-bella",
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
      },
      ctx({ db, now: new Date("2027-01-08T06:00:00.000Z") }),
    );
    expect(outcome?.result.refundNowIfCancelled).toMatchObject({
      eligible: true,
      refundPct: 50,
      refundPaise: 428200,
      refundFormatted: "₹4,282",
    });
  });

  it("reports ineligible refunds under STRICT inside 14 days", async () => {
    const db = makeDb({ listings: [makeListing({ cancellationPolicy: "STRICT" })] });
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      {
        slug: "casa-bella",
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
      },
      ctx({ db }),
    );
    expect(outcome?.result.refundNowIfCancelled).toMatchObject({
      eligible: false,
      refundPct: 0,
      refundPaise: 0,
      refundFormatted: "₹0",
    });
  });

  it("reports a 50% refund under STRICT when 14+ days remain", async () => {
    const db = makeDb({ listings: [makeListing({ cancellationPolicy: "STRICT" })] });
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      {
        slug: "casa-bella",
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
      },
      ctx({ db, now: new Date("2026-12-25T06:00:00.000Z") }),
    );
    expect(outcome?.result.refundNowIfCancelled).toMatchObject({
      eligible: true,
      refundPct: 50,
      refundPaise: 428200,
      refundFormatted: "₹4,282",
    });
  });

  it("returns found:false for unknown or unpublished listings", async () => {
    const db = makeDb({ listings: [makeListing({ status: "DRAFT" })] });
    const outcome = await executeAssistantTool(
      "getCancellationPolicy",
      { slug: "casa-bella" },
      ctx({ db }),
    );
    expect(outcome?.found).toBe(false);
    expect(outcome?.result).toEqual({ found: false });
  });
});
