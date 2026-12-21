import { getPublishedListing } from "@/lib/listing-detail";
import { formatINR } from "@/lib/utils";
import { OG_CONTENT_TYPE, OG_SIZE, renderListingOgImage } from "@/lib/og-image";

export const alt = "Stay on RoHouse";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const listing = await getPublishedListing(slug).catch(() => null);

  if (!listing) {
    return renderListingOgImage(null);
  }

  const location = [listing.neighborhood, listing.city].filter(Boolean).join(", ");
  return renderListingOgImage({
    title: listing.title,
    location,
    priceLabel: `${formatINR(listing.basePricePaise)} / night`,
    rating: listing.rating,
    reviewCount: listing.reviewCount,
  });
}
