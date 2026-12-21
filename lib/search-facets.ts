import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/db";

export type AmenityFacet = {
  key: string;
  label: string;
  icon: string;
  category: string;
};

export type PriceFacet = {
  /** Lowest published nightly rate, rounded down to a whole ₹100 (rupees, not paise). */
  min: number;
  /** Highest published nightly rate, rounded up to a whole ₹100 (rupees, not paise). */
  max: number;
  /** Slider step in rupees. */
  step: number;
};

export type SearchFacets = {
  amenities: AmenityFacet[];
  price: PriceFacet;
};

const FALLBACK_PRICE: PriceFacet = { min: 0, max: 20000, step: 100 };

/**
 * Filter options for /search: the amenity catalogue and the published nightly
 * price bounds. Cached with the rest of the `listings` data.
 */
export async function getSearchFacets(): Promise<SearchFacets> {
  "use cache";
  cacheLife("hours");
  cacheTag("listings");

  const [amenities, range] = await Promise.all([
    prisma.amenity.findMany({
      orderBy: [{ category: "asc" }, { id: "asc" }],
      select: { key: true, label: true, icon: true, category: true },
    }),
    prisma.listing.aggregate({
      where: { status: "PUBLISHED" },
      _min: { basePricePaise: true },
      _max: { basePricePaise: true },
    }),
  ]);

  const minPaise = range._min.basePricePaise;
  const maxPaise = range._max.basePricePaise;

  let price: PriceFacet = FALLBACK_PRICE;
  if (minPaise !== null && maxPaise !== null && maxPaise > minPaise) {
    const min = Math.max(0, Math.floor(minPaise / 100 / 100) * 100);
    const max = Math.max(min + 100, Math.ceil(maxPaise / 100 / 100) * 100);
    const span = max - min;
    const step = span > 5000 ? 100 : span > 1000 ? 50 : 10;
    price = { min, max, step };
  } else if (minPaise !== null && maxPaise !== null) {
    const only = Math.max(0, Math.floor(minPaise / 100));
    price = { min: only, max: only + 1000, step: 50 };
  }

  return { amenities, price };
}
