import { io } from "next/cache";
import type { Prisma, PropertyType } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  isAvailable,
  toIsoDate,
  type AvailabilityBlock,
  type AvailabilityBooking,
} from "@/lib/availability";
import { buildNightlyPrices, calculatePrice } from "@/lib/pricing";
import { cardSelect, toCard, type CardRow, type ListingCard } from "@/lib/listings";
import { getWorkspaceFees } from "@/lib/admin/settings";
import type { ListingSearchInput, ListingSort } from "@/lib/validation/listings";

export type ListingSearchItem = ListingCard & {
  available: boolean;
  nights?: number;
  totalPaise?: number;
};

export type ListingSearchResult = {
  data: ListingSearchItem[];
  meta: { total: number; page: number; perPage: number; totalPages: number };
};

function buildWhere(input: ListingSearchInput): Prisma.ListingWhereInput {
  const and: Prisma.ListingWhereInput[] = [];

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
  if (input.type.length > 0) {
    and.push({ propertyType: { in: input.type as PropertyType[] } });
  }
  if (input.bedrooms !== undefined) {
    and.push({ bedrooms: { gte: input.bedrooms } });
  }
  if (input.bathrooms !== undefined) {
    and.push({ bathrooms: { gte: input.bathrooms } });
  }
  if (input.minPrice !== undefined) {
    and.push({ basePricePaise: { gte: input.minPrice * 100 } });
  }
  if (input.maxPrice !== undefined) {
    and.push({ basePricePaise: { lte: input.maxPrice * 100 } });
  }
  for (const key of input.amenities) {
    and.push({ amenities: { some: { amenity: { key } } } });
  }
  // Paying guests only — infants do not count toward max guests.
  and.push({ maxGuests: { gte: input.adults + input.children } });

  return { status: "PUBLISHED", ...(and.length > 0 ? { AND: and } : {}) };
}

function buildOrderBy(sort: ListingSort): Prisma.ListingOrderByWithRelationInput[] {
  switch (sort) {
    case "price_asc":
      return [{ basePricePaise: "asc" }, { createdAt: "desc" }];
    case "price_desc":
      return [{ basePricePaise: "desc" }, { createdAt: "desc" }];
    case "newest":
      return [{ createdAt: "desc" }];
    case "rating":
      return [
        { ratingAvg: { sort: "desc", nulls: "last" } },
        { reviewCount: "desc" },
        { createdAt: "desc" },
      ];
    default:
      return [
        { isFeatured: "desc" },
        { ratingAvg: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ];
  }
}

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

type DatedCandidateRow = CardRow & {
  createdAt: Date;
  isFeatured: boolean;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  bookings: Array<{
    checkIn: Date;
    checkOut: Date;
    status: string;
    expiresAt: Date | null;
  }>;
  blocks: Array<{ startDate: Date; endDate: Date }>;
  overrides: Array<{
    startDate: Date;
    endDate: Date;
    nightlyPricePaise: number;
  }>;
};

function sortDatedItems(
  items: Array<ListingSearchItem & { createdAt: Date; isFeatured: boolean }>,
  sort: ListingSort,
): Array<ListingSearchItem & { createdAt: Date; isFeatured: boolean }> {
  const byRatingDesc = (a: ListingSearchItem, b: ListingSearchItem) =>
    (b.rating ?? -1) - (a.rating ?? -1);
  return [...items].sort((a, b) => {
    switch (sort) {
      case "price_asc":
        return a.basePricePaise - b.basePricePaise || +b.createdAt - +a.createdAt;
      case "price_desc":
        return b.basePricePaise - a.basePricePaise || +b.createdAt - +a.createdAt;
      case "newest":
        return +b.createdAt - +a.createdAt;
      case "rating":
        return byRatingDesc(a, b) || b.reviewCount - a.reviewCount;
      default:
        return (
          Number(b.isFeatured) - Number(a.isFeatured) ||
          byRatingDesc(a, b) ||
          +b.createdAt - +a.createdAt
        );
    }
  });
}

/**
 * Search published listings.
 * With dates: filters to listings available for the stay, computes the
 * server-authoritative total (paise) via the shared pricing engine, then
 * paginates. Without dates: paginates in the database.
 */
export async function searchListings(
  input: ListingSearchInput,
): Promise<ListingSearchResult> {
  // With Partial Prefetching, `searchParams` can resolve during runtime
  // prerendering. Mark everything below (Prisma uses crypto.randomUUID and the
  // dated path reads new Date()) as dynamic so it only runs for real requests.
  await io();
  const where = buildWhere(input);
  const { page, perPage } = input;

  if (!input.checkIn || !input.checkOut) {
    const [total, rows] = await prisma.$transaction([
      prisma.listing.count({ where }),
      prisma.listing.findMany({
        where,
        orderBy: buildOrderBy(input.sort),
        skip: (page - 1) * perPage,
        take: perPage,
        select: {
          ...cardSelect,
          images: { select: { url: true, alt: true, isCover: true, position: true } },
          amenities: { select: { amenity: { select: { key: true } } } },
        },
      }),
    ]);
    const data: ListingSearchItem[] = rows.map((row) => ({
      ...toCard(row as unknown as CardRow),
      available: true,
    }));
    return {
      data,
      meta: { total, page, perPage, totalPages: Math.ceil(total / perPage) },
    };
  }

  const { checkIn, checkOut } = input;
  const checkInDate = utcDate(checkIn);
  const checkOutDate = utcDate(checkOut);
  const now = new Date();
  const fees = await getWorkspaceFees();

  const rows = await prisma.listing.findMany({
    where,
    select: {
      ...cardSelect,
      createdAt: true,
      isFeatured: true,
      cleaningFeePaise: true,
      extraGuestFeePaise: true,
      includedGuests: true,
      weeklyDiscountPct: true,
      monthlyDiscountPct: true,
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      images: { select: { url: true, alt: true, isCover: true, position: true } },
      amenities: { select: { amenity: { select: { key: true } } } },
      bookings: {
        where: {
          status: { in: ["PENDING", "CONFIRMED"] },
          checkIn: { lt: checkOutDate },
          checkOut: { gt: checkInDate },
        },
        select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
      },
      blocks: {
        where: { startDate: { lt: checkOutDate }, endDate: { gt: checkInDate } },
        select: { startDate: true, endDate: true },
      },
      overrides: {
        orderBy: { createdAt: "asc" },
        select: { startDate: true, endDate: true, nightlyPricePaise: true },
      },
    },
  });

  const availableItems: Array<
    ListingSearchItem & { createdAt: Date; isFeatured: boolean }
  > = [];

  for (const raw of rows) {
    const row = raw as unknown as DatedCandidateRow;
    const bookings: AvailabilityBooking[] = row.bookings.map((booking) => ({
      checkIn: toIsoDate(booking.checkIn),
      checkOut: toIsoDate(booking.checkOut),
      status: booking.status,
      expiresAt: booking.expiresAt,
    }));
    const blocks: AvailabilityBlock[] = row.blocks.map((block) => ({
      startDate: toIsoDate(block.startDate),
      endDate: toIsoDate(block.endDate),
    }));

    const result = isAvailable(
      {
        minNights: row.minNights,
        maxNights: row.maxNights,
        advanceNoticeDays: row.advanceNoticeDays,
        maxGuests: row.maxGuests,
      },
      bookings,
      blocks,
      { checkIn, checkOut },
      { now, guests: input.adults + input.children },
    );
    if (!result.ok) continue;

    const nightly = buildNightlyPrices({
      checkIn,
      checkOut,
      basePricePaise: row.basePricePaise,
      overrides: row.overrides.map((override) => ({
        startDate: toIsoDate(override.startDate),
        endDate: toIsoDate(override.endDate),
        nightlyPricePaise: override.nightlyPricePaise,
      })),
    });
    const breakdown = calculatePrice({
      nightly,
      cleaningFeePaise: row.cleaningFeePaise,
      extraGuestFeePaise: row.extraGuestFeePaise,
      includedGuests: row.includedGuests,
      adults: input.adults,
      children: input.children,
      infants: input.infants,
      serviceFeePct: fees.serviceFeePct,
      taxPct: fees.taxPct,
      weeklyDiscountPct: row.weeklyDiscountPct,
      monthlyDiscountPct: row.monthlyDiscountPct,
    });

    availableItems.push({
      ...toCard(row),
      available: true,
      nights: breakdown.nights,
      totalPaise: breakdown.totalPaise,
      createdAt: row.createdAt,
      isFeatured: row.isFeatured,
    });
  }

  const sorted = sortDatedItems(availableItems, input.sort);
  const start = (page - 1) * perPage;
  const data: ListingSearchItem[] = sorted
    .slice(start, start + perPage)
    .map((item) => ({
      id: item.id,
      slug: item.slug,
      title: item.title,
      city: item.city,
      neighborhood: item.neighborhood,
      country: item.country,
      propertyType: item.propertyType,
      coverImage: item.coverImage,
      rating: item.rating,
      reviewCount: item.reviewCount,
      maxGuests: item.maxGuests,
      bedrooms: item.bedrooms,
      beds: item.beds,
      bathrooms: item.bathrooms,
      basePricePaise: item.basePricePaise,
      currency: item.currency,
      amenities: item.amenities,
      available: item.available,
      nights: item.nights,
      totalPaise: item.totalPaise,
    }));

  return {
    data,
    meta: {
      total: sorted.length,
      page,
      perPage,
      totalPages: Math.ceil(sorted.length / perPage),
    },
  };
}
