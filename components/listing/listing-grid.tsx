import type { ListingCard as ListingCardData } from "@/lib/listings";
import { ListingCard } from "@/components/listing/listing-card";

export function ListingGrid({
  listings,
  priorityCount = 4,
  emptyState,
}: {
  listings: ListingCardData[];
  priorityCount?: number;
  emptyState?: React.ReactNode;
}) {
  if (listings.length === 0) {
    return <>{emptyState ?? null}</>;
  }

  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {listings.map((listing, index) => (
        <ListingCard
          key={listing.id}
          listing={listing}
          priority={index < priorityCount}
        />
      ))}
    </div>
  );
}
