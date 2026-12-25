import { z } from "zod";
import { prisma } from "@/lib/db";
import { getWorkspaceFees, getWorkspaceSettings } from "@/lib/admin/settings";
import {
  addDaysIso,
  isAvailable,
  toIsoDate,
  type AvailabilityBlock,
  type AvailabilityBooking,
} from "@/lib/availability";
import { evaluateCancellation, policyDetails } from "@/lib/booking-policy";
import {
  buildQuote,
  computeStayQuote,
  findAlternativeRanges,
  type QuoteListing,
  type QuoteOverride,
} from "@/lib/booking-quote";
import type { CancellationPolicyKey } from "@/lib/constants";
import { buildNightlyPrices, calculatePrice } from "@/lib/pricing";
import { formatINR, isValidIsoDate, nightsBetween } from "@/lib/utils";
import { BOOKING_REFERENCE_RE, normalizeReference } from "@/lib/validation/bookings";
import { PROPERTY_TYPES } from "@/lib/validation/listings";
import type { AssistantLink } from "@/lib/validation/assistant";
import type { ProviderToolSchema } from "@/lib/ai/provider";

/**
 * Strictly read-only domain tools for the AI Booking Assistant.
 *
 * Every sensitive field (guest_email, guest_phone, payment_id, payment_order_id,
 * notes, manager/owner data, exact coordinates, draft listings) is stripped at
 * the tool boundary — never left to prompt compliance alone.
 */

export const READ_ONLY_TOOL_NAMES = [
  "lookupBooking",
  "getListing",
  "searchListings",
  "checkAvailability",
  "quotePrice",
  "getCancellationPolicy",
] as const;

export type ReadOnlyToolName = (typeof READ_ONLY_TOOL_NAMES)[number];

export type AssistantToolContext = {
  /** Signed-in user ID (allows looking up own bookings without re-typing email). */
  guestId?: string | null;
  /** Verification email supplied out-of-band via `context.email` (never logged). */
  guestEmail?: string | null;
  now?: Date;
  /** Injectable read-only Prisma subset for deterministic unit tests. */
  db?: AssistantToolDb;
  /** Injectable workspace settings loader for deterministic unit tests. */
  getFees?: () => Promise<{ serviceFeePct: number; taxPct: number }>;
  getDefaultPolicy?: () => Promise<CancellationPolicyKey>;
};

export type AssistantToolDb = {
  booking: Pick<typeof prisma.booking, "findUnique">;
  listing: Pick<typeof prisma.listing, "findFirst" | "findMany">;
};

export type ToolExecutionOutcome = {
  name: ReadOnlyToolName;
  result: Record<string, unknown>;
  source?: string;
  link?: AssistantLink;
  /** Set when `lookupBooking` was requested without an email or owner session. */
  needsEmailFor?: string;
  /** True when the tool executed a valid domain lookup and found a match. */
  found?: boolean;
};

const isoDateSchema = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), "Use YYYY-MM-DD date format.");

const slugSchema = z.string().trim().min(1).max(160);

const lookupBookingArgsSchema = z.object({
  reference: z.string().trim().min(1).max(40),
  email: z.string().trim().toLowerCase().max(254).optional(),
});

const getListingArgsSchema = z.object({
  slug: slugSchema,
});

const searchListingsArgsSchema = z.object({
  destination: z.string().trim().max(120).optional(),
  checkIn: isoDateSchema.optional(),
  checkOut: isoDateSchema.optional(),
  guests: z.coerce.number().int().min(1).max(50).optional(),
  maxNightlyPaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  amenities: z.array(z.string().trim().max(60)).max(12).optional(),
  propertyType: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((value) => {
      if (!value) return undefined;
      const list = Array.isArray(value) ? value : [value];
      return list
        .map((entry) => entry.trim().toUpperCase())
        .filter((entry): entry is (typeof PROPERTY_TYPES)[number] =>
          (PROPERTY_TYPES as readonly string[]).includes(entry),
        );
    }),
  limit: z.coerce.number().int().min(1).max(8).default(5),
});

const checkAvailabilityArgsSchema = z.object({
  slug: slugSchema,
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
});

const quotePriceArgsSchema = z.object({
  slug: slugSchema,
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  adults: z.coerce.number().int().min(1).max(50),
  children: z.coerce.number().int().min(0).max(50).default(0),
  infants: z.coerce.number().int().min(0).max(20).default(0),
});

const getCancellationPolicyArgsSchema = z.object({
  slug: slugSchema,
  checkIn: isoDateSchema.optional(),
  checkOut: isoDateSchema.optional(),
});

/** Tool JSON schemas advertised to the LLM (all strictly read-only). */
export const TOOL_SCHEMAS: readonly ProviderToolSchema[] = [
  {
    name: "lookupBooking",
    description:
      "Look up a guest booking by reference (RH-XXXXXX). Requires either a matching guest email or a signed-in owner session. Returns only safe summary fields.",
    parameters: {
      type: "object",
      properties: {
        reference: {
          type: "string",
          description: "Booking reference in the format RH-XXXXXX.",
        },
        email: {
          type: "string",
          description: "Email address used when creating the booking.",
        },
      },
      required: ["reference"],
    },
  },
  {
    name: "getListing",
    description:
      "Get public details for a single published listing by slug (title, city, area, amenities, capacity, base price, rules, check-in/out times, cancellation policy, rating).",
    parameters: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Listing URL slug." },
      },
      required: ["slug"],
    },
  },
  {
    name: "searchListings",
    description:
      "Search published RoHouse stays by destination, optional dates, guests, max nightly price (in paise), amenities, or property type. Returns up to 8 stays.",
    parameters: {
      type: "object",
      properties: {
        destination: {
          type: "string",
          description: "City, region, or area (e.g. Goa).",
        },
        checkIn: { type: "string", description: "Check-in date YYYY-MM-DD." },
        checkOut: { type: "string", description: "Check-out date YYYY-MM-DD." },
        guests: {
          type: "integer",
          description: "Total paying guests (adults + children).",
        },
        maxNightlyPaise: {
          type: "integer",
          description: "Maximum nightly base price in paise (e.g. 300000 for ₹3,000).",
        },
        amenities: {
          type: "array",
          items: { type: "string" },
          description: "Amenity keys such as wifi, kitchen, ac, parking, pool.",
        },
        propertyType: {
          type: "string",
          description: "APARTMENT, STUDIO, VILLA, HOUSE, ROOM, or LOFT.",
        },
        limit: { type: "integer", description: "Max results (default 5, max 8)." },
      },
    },
  },
  {
    name: "checkAvailability",
    description:
      "Check if a published listing is available for the given date range (YYYY-MM-DD). Returns nearest available alternative ranges when unavailable.",
    parameters: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Listing URL slug." },
        checkIn: { type: "string", description: "Check-in date YYYY-MM-DD." },
        checkOut: { type: "string", description: "Check-out date YYYY-MM-DD." },
      },
      required: ["slug", "checkIn", "checkOut"],
    },
  },
  {
    name: "quotePrice",
    description:
      "Compute the exact stay price breakdown in paise and formatted INR (₹) using RoHouse pricing and availability rules.",
    parameters: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Listing URL slug." },
        checkIn: { type: "string", description: "Check-in date YYYY-MM-DD." },
        checkOut: { type: "string", description: "Check-out date YYYY-MM-DD." },
        adults: { type: "integer", description: "Number of adults (minimum 1)." },
        children: { type: "integer", description: "Number of children (default 0)." },
        infants: { type: "integer", description: "Number of infants (default 0)." },
      },
      required: ["slug", "checkIn", "checkOut", "adults"],
    },
  },
  {
    name: "getCancellationPolicy",
    description:
      "Get the cancellation policy for a published listing, and optionally compute refund eligibility if checkIn (and checkOut) dates are provided.",
    parameters: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Listing URL slug." },
        checkIn: { type: "string", description: "Optional check-in date YYYY-MM-DD." },
        checkOut: {
          type: "string",
          description: "Optional check-out date YYYY-MM-DD.",
        },
      },
      required: ["slug"],
    },
  },
];

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function windowFor(checkIn: string, checkOut: string) {
  const startIso = addDaysIso(checkIn, -92) || checkIn;
  const endIso = addDaysIso(checkOut, 92) || checkOut;
  return { windowStart: utcDate(startIso), windowEnd: utcDate(endIso) };
}

function toQuoteListing(listing: {
  id: string;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  maxGuests: number;
}): QuoteListing {
  return {
    id: listing.id,
    basePricePaise: listing.basePricePaise,
    cleaningFeePaise: listing.cleaningFeePaise,
    extraGuestFeePaise: listing.extraGuestFeePaise,
    includedGuests: listing.includedGuests,
    weeklyDiscountPct: listing.weeklyDiscountPct,
    monthlyDiscountPct: listing.monthlyDiscountPct,
    minNights: listing.minNights,
    maxNights: listing.maxNights,
    advanceNoticeDays: listing.advanceNoticeDays,
    maxGuests: listing.maxGuests,
  };
}

function formatFullAddress(listing: {
  addressLine: string | null;
  neighborhood: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
}): string | null {
  const parts = [
    listing.addressLine,
    listing.neighborhood,
    listing.city,
    listing.region,
    listing.postalCode,
  ].filter((part): part is string => Boolean(part && part.trim()));
  return parts.length > 0 ? parts.join(", ") : null;
}

function toReadOnlyBookings(
  rows: Array<{
    checkIn: Date;
    checkOut: Date;
    status: string;
    expiresAt: Date | null;
  }>,
): AvailabilityBooking[] {
  return rows.map((row) => ({
    checkIn: toIsoDate(row.checkIn),
    checkOut: toIsoDate(row.checkOut),
    status: row.status,
    expiresAt: row.expiresAt,
  }));
}

function toReadOnlyBlocks(
  rows: Array<{ startDate: Date; endDate: Date }>,
): AvailabilityBlock[] {
  return rows.map((row) => ({
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
  }));
}

function toReadOnlyOverrides(
  rows: Array<{ startDate: Date; endDate: Date; nightlyPricePaise: number }>,
): QuoteOverride[] {
  return rows.map((row) => ({
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
    nightlyPricePaise: row.nightlyPricePaise,
  }));
}

function isReadOnlyToolName(name: string): name is ReadOnlyToolName {
  return (READ_ONLY_TOOL_NAMES as readonly string[]).includes(name);
}

// ─────────────────────────────────────────────────────────────────────────────
// Individual read-only tool implementations
// ─────────────────────────────────────────────────────────────────────────────

async function runLookupBooking(
  rawArgs: unknown,
  ctx: AssistantToolContext,
): Promise<ToolExecutionOutcome> {
  const parsed = lookupBookingArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      name: "lookupBooking",
      result: { found: false },
      source: "booking",
      found: false,
    };
  }

  const reference = normalizeReference(parsed.data.reference);
  if (!BOOKING_REFERENCE_RE.test(reference)) {
    return {
      name: "lookupBooking",
      result: { found: false },
      source: "booking",
      found: false,
    };
  }

  const candidateEmail = (parsed.data.email || ctx.guestEmail || "")
    .trim()
    .toLowerCase();
  const hasOwnerSession = Boolean(ctx.guestId);

  if (!candidateEmail && !hasOwnerSession) {
    return {
      name: "lookupBooking",
      result: {
        found: false,
        needsEmail: true,
        message: "Ask the guest for the email address used for this booking.",
      },
      source: "booking",
      needsEmailFor: reference,
      found: false,
    };
  }

  const db = ctx.db ?? prisma;
  const booking = await db.booking.findUnique({
    where: { reference },
    select: {
      reference: true,
      guestId: true,
      guestEmail: true,
      status: true,
      paymentStatus: true,
      checkIn: true,
      checkOut: true,
      nights: true,
      adults: true,
      children: true,
      infants: true,
      totalPaise: true,
      currency: true,
      listing: {
        select: {
          slug: true,
          title: true,
          city: true,
          neighborhood: true,
          region: true,
          postalCode: true,
          addressLine: true,
          cancellationPolicy: true,
          checkInTime: true,
          checkOutTime: true,
        },
      },
    },
  });

  if (!booking) {
    return {
      name: "lookupBooking",
      result: { found: false },
      source: "booking",
      found: false,
    };
  }

  // Enforce identity strictly in code: matching email OR signed-in booking owner.
  const emailMatches =
    Boolean(candidateEmail) && booking.guestEmail.toLowerCase() === candidateEmail;
  const ownerMatches = Boolean(ctx.guestId) && booking.guestId === ctx.guestId;

  if (!emailMatches && !ownerMatches) {
    return {
      name: "lookupBooking",
      result: { found: false },
      source: "booking",
      found: false,
    };
  }

  const bookingHref = `/booking/${booking.reference}`;
  const addressLine =
    booking.status === "CONFIRMED" ? formatFullAddress(booking.listing) : null;

  return {
    name: "lookupBooking",
    source: "booking",
    found: true,
    link: { label: "View booking", href: bookingHref },
    result: {
      found: true,
      reference: booking.reference,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      checkIn: toIsoDate(booking.checkIn),
      checkOut: toIsoDate(booking.checkOut),
      nights: booking.nights,
      guests: {
        adults: booking.adults,
        children: booking.children,
        infants: booking.infants,
      },
      listing: {
        slug: booking.listing.slug,
        title: booking.listing.title,
        city: booking.listing.city,
        neighborhood: booking.listing.neighborhood,
        cancellationPolicy: booking.listing.cancellationPolicy,
      },
      totalPaise: booking.totalPaise,
      totalFormatted: formatINR(booking.totalPaise),
      currency: booking.currency,
      checkInTime: booking.listing.checkInTime,
      checkOutTime: booking.listing.checkOutTime,
      ...(addressLine ? { addressLine } : {}),
      links: { booking: bookingHref },
    },
  };
}

async function runGetListing(
  rawArgs: unknown,
  ctx: AssistantToolContext,
): Promise<ToolExecutionOutcome> {
  const parsed = getListingArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      name: "getListing",
      result: { found: false },
      source: "listing",
      found: false,
    };
  }

  const db = ctx.db ?? prisma;
  const listing = await db.listing.findFirst({
    where: { slug: parsed.data.slug, status: "PUBLISHED" },
    select: {
      slug: true,
      title: true,
      description: true,
      propertyType: true,
      city: true,
      region: true,
      neighborhood: true,
      maxGuests: true,
      bedrooms: true,
      beds: true,
      bathrooms: true,
      basePricePaise: true,
      cleaningFeePaise: true,
      extraGuestFeePaise: true,
      includedGuests: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      checkInTime: true,
      checkOutTime: true,
      cancellationPolicy: true,
      ratingAvg: true,
      reviewCount: true,
      currency: true,
      amenities: { select: { amenity: { select: { key: true, label: true } } } },
      images: { select: { id: true } },
    },
  });

  if (!listing) {
    return {
      name: "getListing",
      result: { found: false },
      source: "listing",
      found: false,
    };
  }

  const rating = listing.ratingAvg == null ? null : Number(listing.ratingAvg);

  return {
    name: "getListing",
    source: "listing",
    found: true,
    link: { label: "Open listing", href: `/listings/${listing.slug}` },
    result: {
      found: true,
      slug: listing.slug,
      title: listing.title,
      description: listing.description.slice(0, 600),
      propertyType: listing.propertyType,
      city: listing.city,
      region: listing.region,
      neighborhood: listing.neighborhood,
      capacity: {
        maxGuests: listing.maxGuests,
        bedrooms: listing.bedrooms,
        beds: listing.beds,
        bathrooms: Number(listing.bathrooms),
      },
      basePricePaise: listing.basePricePaise,
      basePriceFormatted: formatINR(listing.basePricePaise),
      cleaningFeePaise: listing.cleaningFeePaise,
      extraGuestFeePaise: listing.extraGuestFeePaise,
      includedGuests: listing.includedGuests,
      minNights: listing.minNights,
      maxNights: listing.maxNights,
      advanceNoticeDays: listing.advanceNoticeDays,
      checkInTime: listing.checkInTime,
      checkOutTime: listing.checkOutTime,
      cancellationPolicy: listing.cancellationPolicy,
      rating: Number.isFinite(rating) ? rating : null,
      reviewCount: listing.reviewCount,
      currency: listing.currency,
      amenities: listing.amenities.map((link) => ({
        key: link.amenity.key,
        label: link.amenity.label,
      })),
      imageCount: listing.images.length,
    },
  };
}

async function runSearchListings(
  rawArgs: unknown,
  ctx: AssistantToolContext,
): Promise<ToolExecutionOutcome> {
  const parsed = searchListingsArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      name: "searchListings",
      result: { listings: [], totalMatches: 0, error: "Invalid search filters." },
      source: "search",
    };
  }

  const input = parsed.data;
  const hasDates = Boolean(input.checkIn && input.checkOut);
  const adults = input.guests ?? 1;
  const now = ctx.now ?? new Date();
  const db = ctx.db ?? prisma;

  const and: Array<Record<string, unknown>> = [];
  if (input.destination) {
    const q = input.destination;
    and.push({
      OR: [
        { city: { contains: q, mode: "insensitive" } },
        { region: { contains: q, mode: "insensitive" } },
        { neighborhood: { contains: q, mode: "insensitive" } },
        { title: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (input.propertyType && input.propertyType.length > 0) {
    and.push({ propertyType: { in: input.propertyType } });
  }
  if (input.maxNightlyPaise !== undefined) {
    and.push({ basePricePaise: { lte: input.maxNightlyPaise } });
  }
  if (input.amenities) {
    for (const key of input.amenities) {
      const normalized = key.trim().toLowerCase();
      if (/^[a-z0-9_]+$/.test(normalized)) {
        and.push({ amenities: { some: { amenity: { key: normalized } } } });
      }
    }
  }
  and.push({ maxGuests: { gte: adults } });

  const where = { status: "PUBLISHED" as const, AND: and };

  const rows = await db.listing.findMany({
    where,
    orderBy: [{ isFeatured: "desc" }, { ratingAvg: { sort: "desc", nulls: "last" } }],
    select: {
      id: true,
      slug: true,
      title: true,
      city: true,
      neighborhood: true,
      basePricePaise: true,
      cleaningFeePaise: true,
      extraGuestFeePaise: true,
      includedGuests: true,
      weeklyDiscountPct: true,
      monthlyDiscountPct: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      maxGuests: true,
      images: {
        select: { url: true, alt: true, isCover: true, position: true },
        orderBy: [{ isCover: "desc" }, { position: "asc" }],
      },
      ...(hasDates && input.checkIn && input.checkOut
        ? {
            bookings: {
              where: {
                status: { in: ["PENDING", "CONFIRMED"] },
                checkIn: { lt: utcDate(input.checkOut) },
                checkOut: { gt: utcDate(input.checkIn) },
              },
              select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
            },
            blocks: {
              where: {
                startDate: { lt: utcDate(input.checkOut) },
                endDate: { gt: utcDate(input.checkIn) },
              },
              select: { startDate: true, endDate: true },
            },
            overrides: {
              orderBy: { createdAt: "asc" },
              select: { startDate: true, endDate: true, nightlyPricePaise: true },
            },
          }
        : {}),
    },
  });

  const fees = hasDates ? await (ctx.getFees ?? getWorkspaceFees)() : null;

  type SearchOutItem = {
    slug: string;
    title: string;
    city: string;
    neighborhood: string | null;
    basePricePaise: number;
    basePriceFormatted: string;
    totalPaise?: number;
    totalFormatted?: string;
    coverImage: string | null;
  };

  const matched: SearchOutItem[] = [];

  for (const row of rows) {
    if (hasDates && input.checkIn && input.checkOut && fees) {
      const bookingRows =
        (
          row as {
            bookings?: Array<{
              checkIn: Date;
              checkOut: Date;
              status: string;
              expiresAt: Date | null;
            }>;
          }
        ).bookings ?? [];
      const blockRows =
        (row as { blocks?: Array<{ startDate: Date; endDate: Date }> }).blocks ?? [];
      const overrideRows =
        (
          row as {
            overrides?: Array<{
              startDate: Date;
              endDate: Date;
              nightlyPricePaise: number;
            }>;
          }
        ).overrides ?? [];

      const availability = isAvailable(
        {
          minNights: row.minNights,
          maxNights: row.maxNights,
          advanceNoticeDays: row.advanceNoticeDays,
          maxGuests: row.maxGuests,
        },
        toReadOnlyBookings(bookingRows),
        toReadOnlyBlocks(blockRows),
        { checkIn: input.checkIn, checkOut: input.checkOut },
        { now, guests: adults },
      );
      if (!availability.ok) continue;

      const nightly = buildNightlyPrices({
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        basePricePaise: row.basePricePaise,
        overrides: toReadOnlyOverrides(overrideRows),
      });
      const breakdown = calculatePrice({
        nightly,
        cleaningFeePaise: row.cleaningFeePaise,
        extraGuestFeePaise: row.extraGuestFeePaise,
        includedGuests: row.includedGuests,
        adults,
        children: 0,
        infants: 0,
        serviceFeePct: fees.serviceFeePct,
        taxPct: fees.taxPct,
        weeklyDiscountPct: row.weeklyDiscountPct,
        monthlyDiscountPct: row.monthlyDiscountPct,
      });

      const cover = row.images[0]?.url ?? null;
      matched.push({
        slug: row.slug,
        title: row.title,
        city: row.city,
        neighborhood: row.neighborhood,
        basePricePaise: row.basePricePaise,
        basePriceFormatted: formatINR(row.basePricePaise),
        totalPaise: breakdown.totalPaise,
        totalFormatted: formatINR(breakdown.totalPaise),
        coverImage: cover,
      });
    } else {
      matched.push({
        slug: row.slug,
        title: row.title,
        city: row.city,
        neighborhood: row.neighborhood,
        basePricePaise: row.basePricePaise,
        basePriceFormatted: formatINR(row.basePricePaise),
        coverImage: row.images[0]?.url ?? null,
      });
    }
  }

  const limit = Math.min(8, Math.max(1, input.limit));
  const listings = matched.slice(0, limit);

  const searchParams = new URLSearchParams();
  if (input.destination) searchParams.set("destination", input.destination);
  if (input.checkIn && input.checkOut) {
    searchParams.set("checkIn", input.checkIn);
    searchParams.set("checkOut", input.checkOut);
  }
  if (input.guests) searchParams.set("adults", String(input.guests));
  const searchHref = searchParams.toString()
    ? `/search?${searchParams.toString()}`
    : "/search";

  return {
    name: "searchListings",
    source: "search",
    found: listings.length > 0,
    link:
      listings.length === 1 && listings[0]
        ? { label: "Open listing", href: `/listings/${listings[0].slug}` }
        : { label: "Browse stays", href: searchHref },
    result: {
      listings,
      totalMatches: matched.length,
    },
  };
}

async function runCheckAvailability(
  rawArgs: unknown,
  ctx: AssistantToolContext,
): Promise<ToolExecutionOutcome> {
  const parsed = checkAvailabilityArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      name: "checkAvailability",
      source: "availability",
      result: { found: false, available: false, reason: "INVALID_RANGE" },
    };
  }

  const { slug, checkIn, checkOut } = parsed.data;
  const now = ctx.now ?? new Date();
  const db = ctx.db ?? prisma;
  const { windowStart, windowEnd } = windowFor(checkIn, checkOut);

  const listing = await db.listing.findFirst({
    where: { slug, status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      basePricePaise: true,
      cleaningFeePaise: true,
      extraGuestFeePaise: true,
      includedGuests: true,
      weeklyDiscountPct: true,
      monthlyDiscountPct: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      maxGuests: true,
      bookings: {
        where: {
          status: { in: ["PENDING", "CONFIRMED"] },
          checkIn: { lt: windowEnd },
          checkOut: { gt: windowStart },
        },
        select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
      },
      blocks: {
        where: {
          startDate: { lt: windowEnd },
          endDate: { gt: windowStart },
        },
        select: { startDate: true, endDate: true },
      },
      overrides: {
        where: {
          startDate: { lt: windowEnd },
          endDate: { gt: windowStart },
        },
        orderBy: { createdAt: "asc" },
        select: { startDate: true, endDate: true, nightlyPricePaise: true },
      },
    },
  });

  if (!listing) {
    return {
      name: "checkAvailability",
      source: "availability",
      found: false,
      result: { found: false, available: false },
    };
  }

  const bookings = toReadOnlyBookings(listing.bookings);
  const blocks = toReadOnlyBlocks(listing.blocks);
  const result = isAvailable(listing, bookings, blocks, { checkIn, checkOut }, { now });

  if (result.ok) {
    return {
      name: "checkAvailability",
      source: "availability",
      found: true,
      link: {
        label: "See availability",
        href: `/listings/${listing.slug}#availability`,
      },
      result: {
        found: true,
        slug: listing.slug,
        available: true,
        checkIn,
        checkOut,
        minNights: listing.minNights,
        maxNights: listing.maxNights,
      },
    };
  }

  const suggestions =
    result.reason === "INVALID_RANGE"
      ? []
      : findAlternativeRanges({
          listing: toQuoteListing(listing),
          overrides: toReadOnlyOverrides(listing.overrides),
          bookings,
          blocks,
          requested: { checkIn, checkOut, adults: 1, children: 0, infants: 0 },
          now,
          limit: 3,
          searchDays: 90,
        }).map((alt) => ({ checkIn: alt.checkIn, checkOut: alt.checkOut }));

  return {
    name: "checkAvailability",
    source: "availability",
    found: true,
    link: { label: "See availability", href: `/listings/${listing.slug}#availability` },
    result: {
      found: true,
      slug: listing.slug,
      available: false,
      reason: result.reason,
      minNights: listing.minNights,
      maxNights: listing.maxNights,
      ...(suggestions.length > 0 ? { nextAvailableRanges: suggestions } : {}),
    },
  };
}

async function runQuotePrice(
  rawArgs: unknown,
  ctx: AssistantToolContext,
): Promise<ToolExecutionOutcome> {
  const parsed = quotePriceArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      name: "quotePrice",
      source: "pricing",
      result: { found: false, available: false, reason: "INVALID_RANGE" },
    };
  }

  const input = parsed.data;
  const now = ctx.now ?? new Date();
  const db = ctx.db ?? prisma;
  const { windowStart, windowEnd } = windowFor(input.checkIn, input.checkOut);

  const listing = await db.listing.findFirst({
    where: { slug: input.slug, status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      basePricePaise: true,
      cleaningFeePaise: true,
      extraGuestFeePaise: true,
      includedGuests: true,
      weeklyDiscountPct: true,
      monthlyDiscountPct: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      maxGuests: true,
      bookings: {
        where: {
          status: { in: ["PENDING", "CONFIRMED"] },
          checkIn: { lt: windowEnd },
          checkOut: { gt: windowStart },
        },
        select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
      },
      blocks: {
        where: {
          startDate: { lt: windowEnd },
          endDate: { gt: windowStart },
        },
        select: { startDate: true, endDate: true },
      },
      overrides: {
        where: {
          startDate: { lt: windowEnd },
          endDate: { gt: windowStart },
        },
        orderBy: { createdAt: "asc" },
        select: { startDate: true, endDate: true, nightlyPricePaise: true },
      },
    },
  });

  if (!listing) {
    return {
      name: "quotePrice",
      source: "pricing",
      found: false,
      result: { found: false },
    };
  }

  const fees = await (ctx.getFees ?? getWorkspaceFees)();
  const quoteListing = toQuoteListing(listing);
  const overrides = toReadOnlyOverrides(listing.overrides);
  const bookings = toReadOnlyBookings(listing.bookings);
  const blocks = toReadOnlyBlocks(listing.blocks);

  const stayResult = computeStayQuote({
    listing: quoteListing,
    overrides,
    bookings,
    blocks,
    input: {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      adults: input.adults,
      children: input.children,
      infants: input.infants,
    },
    now,
    fees,
  });

  if (!stayResult.ok) {
    return {
      name: "quotePrice",
      source: "pricing",
      found: true,
      link: {
        label: "See availability",
        href: `/listings/${listing.slug}#availability`,
      },
      result: {
        found: true,
        available: false,
        reason: stayResult.reason,
        message: stayResult.message,
        ...(stayResult.alternatives.length > 0
          ? {
              alternatives: stayResult.alternatives.map((alt) => ({
                checkIn: alt.checkIn,
                checkOut: alt.checkOut,
                nights: alt.nights,
                totalPaise: alt.totalPaise,
                totalFormatted: formatINR(alt.totalPaise),
              })),
            }
          : {}),
      },
    };
  }

  // Return exact PriceBreakdown fields from calculatePrice plus totalFormatted.
  const nightly = buildNightlyPrices({
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    basePricePaise: listing.basePricePaise,
    overrides,
  });
  const breakdown = calculatePrice({
    nightly,
    cleaningFeePaise: listing.cleaningFeePaise,
    extraGuestFeePaise: listing.extraGuestFeePaise,
    includedGuests: listing.includedGuests,
    adults: input.adults,
    children: input.children,
    infants: input.infants,
    serviceFeePct: fees.serviceFeePct,
    taxPct: fees.taxPct,
    weeklyDiscountPct: listing.weeklyDiscountPct,
    monthlyDiscountPct: listing.monthlyDiscountPct,
  });

  return {
    name: "quotePrice",
    source: "pricing",
    found: true,
    link: { label: "Open listing", href: `/listings/${listing.slug}` },
    result: {
      found: true,
      available: true,
      ...breakdown,
      totalFormatted: formatINR(breakdown.totalPaise),
    },
  };
}

async function runGetCancellationPolicy(
  rawArgs: unknown,
  ctx: AssistantToolContext,
): Promise<ToolExecutionOutcome> {
  const parsed = getCancellationPolicyArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      name: "getCancellationPolicy",
      source: "policy",
      found: false,
      result: { found: false },
    };
  }

  const db = ctx.db ?? prisma;
  const now = ctx.now ?? new Date();
  const listing = await db.listing.findFirst({
    where: { slug: parsed.data.slug, status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      cancellationPolicy: true,
      checkInTime: true,
      checkOutTime: true,
      basePricePaise: true,
      cleaningFeePaise: true,
      extraGuestFeePaise: true,
      includedGuests: true,
      weeklyDiscountPct: true,
      monthlyDiscountPct: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      maxGuests: true,
      overrides: {
        orderBy: { createdAt: "asc" },
        select: { startDate: true, endDate: true, nightlyPricePaise: true },
      },
    },
  });

  if (!listing) {
    return {
      name: "getCancellationPolicy",
      source: "policy",
      found: false,
      result: { found: false },
    };
  }

  const defaultPolicy = ctx.getDefaultPolicy
    ? await ctx.getDefaultPolicy()
    : (await getWorkspaceSettings()).defaultCancellationPolicy;
  const policyKey = (listing.cancellationPolicy ??
    defaultPolicy) as CancellationPolicyKey;
  const details = policyDetails(policyKey);

  let refundNowIfCancelled:
    | {
        eligible: boolean;
        refundPct: number;
        refundPaise?: number;
        refundFormatted?: string;
        message: string;
      }
    | undefined;

  if (parsed.data.checkIn) {
    const decision = evaluateCancellation({
      policy: policyKey,
      checkIn: parsed.data.checkIn,
      checkInTime: listing.checkInTime,
      now,
    });

    let refundPaise: number | undefined;
    if (
      parsed.data.checkOut &&
      nightsBetween(parsed.data.checkIn, parsed.data.checkOut) > 0
    ) {
      const fees = await (ctx.getFees ?? getWorkspaceFees)();
      const quote = buildQuote({
        listing: toQuoteListing(listing),
        overrides: toReadOnlyOverrides(listing.overrides),
        input: {
          checkIn: parsed.data.checkIn,
          checkOut: parsed.data.checkOut,
          adults: 1,
          children: 0,
          infants: 0,
        },
        fees,
      });
      refundPaise = Math.round((quote.totalPaise * decision.refundPct) / 100);
    }

    refundNowIfCancelled = {
      eligible: decision.refundEligible,
      refundPct: decision.refundPct,
      ...(refundPaise !== undefined
        ? { refundPaise, refundFormatted: formatINR(refundPaise) }
        : {}),
      message: decision.message,
    };
  }

  return {
    name: "getCancellationPolicy",
    source: "policy",
    found: true,
    link: { label: "Open listing", href: `/listings/${listing.slug}` },
    result: {
      found: true,
      policy: policyKey,
      label: details.label,
      summary: details.summary,
      checkInTime: listing.checkInTime,
      checkOutTime: listing.checkOutTime,
      ...(refundNowIfCancelled ? { refundNowIfCancelled } : {}),
    },
  };
}

/** Execute a read-only assistant tool by name. Rejects unknown/write tool names. */
export async function executeAssistantTool(
  name: string,
  rawArgs: unknown,
  ctx: AssistantToolContext = {},
): Promise<ToolExecutionOutcome | null> {
  if (!isReadOnlyToolName(name)) return null;

  switch (name) {
    case "lookupBooking":
      return runLookupBooking(rawArgs, ctx);
    case "getListing":
      return runGetListing(rawArgs, ctx);
    case "searchListings":
      return runSearchListings(rawArgs, ctx);
    case "checkAvailability":
      return runCheckAvailability(rawArgs, ctx);
    case "quotePrice":
      return runQuotePrice(rawArgs, ctx);
    case "getCancellationPolicy":
      return runGetCancellationPolicy(rawArgs, ctx);
  }
}
