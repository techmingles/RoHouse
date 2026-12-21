import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/db";
import { LAUNCH_CITIES } from "@/lib/constants";

/** Public card payload for grids and search results. */
export type ListingCard = {
  id: string;
  slug: string;
  title: string;
  city: string;
  neighborhood: string | null;
  country: string;
  propertyType: string;
  coverImage: { url: string; alt: string } | null;
  rating: number | null;
  reviewCount: number;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  basePricePaise: number;
  currency: string;
  amenities: string[];
};

export type CardRow = {
  id: string;
  slug: string;
  title: string;
  city: string;
  neighborhood: string | null;
  country: string;
  propertyType: string;
  ratingAvg: unknown;
  reviewCount: number;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: unknown;
  basePricePaise: number;
  currency: string;
  images: Array<{
    url: string;
    alt: string | null;
    isCover: boolean;
    position: number;
  }>;
  amenities: Array<{ amenity: { key: string } }>;
};

function coverImage(row: CardRow): { url: string; alt: string } | null {
  const cover =
    row.images.find((image) => image.isCover) ??
    [...row.images].sort((a, b) => a.position - b.position)[0];
  if (!cover) return null;
  return { url: cover.url, alt: cover.alt ?? row.title };
}

export function toCard(row: CardRow): ListingCard {
  const rating = row.ratingAvg == null ? null : Number(row.ratingAvg);
  const bathrooms = Number(row.bathrooms);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    city: row.city,
    neighborhood: row.neighborhood,
    country: row.country,
    propertyType: row.propertyType,
    coverImage: coverImage(row),
    rating: Number.isFinite(rating) ? rating : null,
    reviewCount: row.reviewCount,
    maxGuests: row.maxGuests,
    bedrooms: row.bedrooms,
    beds: row.beds,
    bathrooms: Number.isFinite(bathrooms) ? bathrooms : 1,
    basePricePaise: row.basePricePaise,
    currency: row.currency,
    amenities: row.amenities.map((link) => link.amenity.key),
  };
}

export const cardSelect = {
  id: true,
  slug: true,
  title: true,
  city: true,
  neighborhood: true,
  country: true,
  propertyType: true,
  ratingAvg: true,
  reviewCount: true,
  maxGuests: true,
  bedrooms: true,
  beds: true,
  bathrooms: true,
  basePricePaise: true,
  currency: true,
} as const;

/** Published listings marked featured, for the home grid. Cached; invalidated on publish/edit. */
export async function getFeaturedListings(): Promise<ListingCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");
  const rows = await prisma.listing.findMany({
    where: { status: "PUBLISHED", isFeatured: true },
    select: {
      ...cardSelect,
      images: { select: { url: true, alt: true, isCover: true, position: true } },
      amenities: { select: { amenity: { select: { key: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  return rows.map((row) => toCard(row as unknown as CardRow));
}

/** Published listing count per city, for destination tiles. */
export async function getListingCountsByCity(): Promise<
  Array<{ city: string; count: number }>
> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");
  const rows = await prisma.listing.groupBy({
    by: ["city"],
    where: { status: "PUBLISHED" },
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
  });
  return rows.map((row) => ({ city: row.city, count: row._count.id }));
}

export type DestinationTile = {
  name: string;
  region: string;
  blurb: string;
  count: number;
  coverImage: { url: string; alt: string } | null;
};

/** Launch-city tiles with listing counts and a representative cover photo. */
export async function getDestinationTiles(): Promise<DestinationTile[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");
  return Promise.all(
    LAUNCH_CITIES.map(async (city) => {
      const listings = await prisma.listing.findMany({
        where: { status: "PUBLISHED", city: city.name },
        select: {
          title: true,
          images: {
            select: { url: true, alt: true, isCover: true, position: true },
            orderBy: { position: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      const firstImage =
        listings.flatMap((listing) => listing.images).find((image) => image.isCover) ??
        listings.flatMap((listing) => listing.images)[0];
      return {
        name: city.name,
        region: city.region,
        blurb: city.blurb,
        count: listings.length,
        coverImage: firstImage
          ? { url: firstImage.url, alt: firstImage.alt ?? `${city.name} stay` }
          : null,
      };
    }),
  );
}
