import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/db";
import type { CancellationPolicyKey } from "@/lib/constants";
import { toIsoDate } from "@/lib/availability";
import { cardSelect, toCard, type CardRow, type ListingCard } from "@/lib/listings";

export type ListingImageDto = {
  id: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  position: number;
  isCover: boolean;
};

export type ListingAmenityDto = {
  key: string;
  label: string;
  icon: string;
  category: string;
};

export type PriceOverrideDto = {
  id: string;
  startDate: string;
  endDate: string;
  nightlyPricePaise: number;
  minNights: number | null;
};

export type ListingHostDto = {
  name: string;
  avatarUrl: string | null;
  role: string;
};

/** Full public listing payload (area-level location only — no street address). */
export type ListingDetail = {
  id: string;
  slug: string;
  title: string;
  description: string;
  propertyType: string;
  city: string;
  region: string | null;
  neighborhood: string | null;
  country: string;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  currency: string;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  checkInTime: string;
  checkOutTime: string;
  instantBook: boolean;
  cancellationPolicy: CancellationPolicyKey;
  rating: number | null;
  reviewCount: number;
  isFeatured: boolean;
  host: ListingHostDto | null;
  images: ListingImageDto[];
  amenities: ListingAmenityDto[];
  overrides: PriceOverrideDto[];
  createdAt: string;
  updatedAt: string;
};

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Published listing by slug. Cached with tag `listings` — invalidate with
 * `revalidateTag('listings')` after admin publish/edit (Phase 5).
 */
export async function getPublishedListing(slug: string): Promise<ListingDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");

  const listing = await prisma.listing.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: {
      manager: { select: { name: true, avatarUrl: true, role: true } },
      images: { orderBy: [{ isCover: "desc" }, { position: "asc" }] },
      amenities: { include: { amenity: true }, orderBy: { amenityId: "asc" } },
      overrides: { orderBy: { startDate: "asc" } },
    },
  });
  if (!listing) return null;

  return {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    description: listing.description,
    propertyType: listing.propertyType,
    city: listing.city,
    region: listing.region,
    neighborhood: listing.neighborhood,
    country: listing.country,
    postalCode: listing.postalCode,
    latitude: toNumber(listing.latitude),
    longitude: toNumber(listing.longitude),
    maxGuests: listing.maxGuests,
    bedrooms: listing.bedrooms,
    beds: listing.beds,
    bathrooms: toNumber(listing.bathrooms) ?? 1,
    basePricePaise: listing.basePricePaise,
    cleaningFeePaise: listing.cleaningFeePaise,
    extraGuestFeePaise: listing.extraGuestFeePaise,
    includedGuests: listing.includedGuests,
    currency: listing.currency,
    weeklyDiscountPct: listing.weeklyDiscountPct,
    monthlyDiscountPct: listing.monthlyDiscountPct,
    minNights: listing.minNights,
    maxNights: listing.maxNights,
    advanceNoticeDays: listing.advanceNoticeDays,
    checkInTime: listing.checkInTime,
    checkOutTime: listing.checkOutTime,
    instantBook: listing.instantBook,
    cancellationPolicy: listing.cancellationPolicy,
    rating: toNumber(listing.ratingAvg),
    reviewCount: listing.reviewCount,
    isFeatured: listing.isFeatured,
    host: listing.manager
      ? {
          name: listing.manager.name,
          avatarUrl: listing.manager.avatarUrl,
          role: listing.manager.role,
        }
      : null,
    images: listing.images.map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt ?? listing.title,
      width: image.width,
      height: image.height,
      position: image.position,
      isCover: image.isCover,
    })),
    amenities: listing.amenities.map((link) => ({
      key: link.amenity.key,
      label: link.amenity.label,
      icon: link.amenity.icon,
      category: link.amenity.category,
    })),
    overrides: listing.overrides.map((override) => ({
      id: override.id,
      startDate: toIsoDate(override.startDate),
      endDate: toIsoDate(override.endDate),
      nightlyPricePaise: override.nightlyPricePaise,
      minNights: override.minNights,
    })),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
  };
}

/** Published slugs for sitemap + static params. Cached with tag `listings`. */
export async function getPublishedSlugs(): Promise<
  Array<{ slug: string; updatedAt: string }>
> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");
  const rows = await prisma.listing.findMany({
    where: { status: "PUBLISHED" },
    select: { slug: true, updatedAt: true },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => ({
    slug: row.slug,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** Similar published listings in the same city (excluding current). */
export async function getSimilarListings(
  city: string,
  excludeId: string,
): Promise<ListingCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");
  const rows = await prisma.listing.findMany({
    where: { status: "PUBLISHED", city, id: { not: excludeId } },
    select: {
      ...cardSelect,
      images: { select: { url: true, alt: true, isCover: true, position: true } },
      amenities: { select: { amenity: { select: { key: true } } } },
    },
    orderBy: [{ ratingAvg: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 4,
  });
  return rows.map((row) => toCard(row as unknown as CardRow));
}
