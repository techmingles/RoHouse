import { ListingGridSkeleton } from "@/components/listing/listing-card-skeleton";

/** Fallback for the /search results region while params + query run (6 card skeletons). */
export function SearchResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading search results">
      <div className="h-[76px] animate-pulse rounded-2xl bg-muted" aria-hidden />
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="hidden lg:block" aria-hidden>
          <div className="h-[560px] animate-pulse rounded-2xl bg-muted" />
        </div>
        <div aria-hidden>
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="h-6 w-48 animate-pulse rounded bg-muted" />
              <div className="mt-2 h-4 w-64 animate-pulse rounded bg-muted" />
            </div>
            <div className="h-10 w-40 animate-pulse rounded-xl bg-muted" />
          </div>
          <div className="mt-6">
            <ListingGridSkeleton count={6} className="xl:grid-cols-3" />
          </div>
        </div>
      </div>
    </div>
  );
}
