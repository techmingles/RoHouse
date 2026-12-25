import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchContent } from "@/app/(public)/search/search-content";
import { SearchResultsSkeleton } from "@/app/(public)/search/search-skeleton";
import { pageMetadata } from "@/lib/seo";
import type { SearchParamsRecord } from "@/lib/search-params";

export const metadata: Metadata = pageMetadata({
  title: "Find your stay",
  description:
    "Search verified apartments, villas, studios and lofts across Goa, Mumbai, Jaipur and Manali. Filter by dates, price, amenities and property type with transparent ₹ pricing.",
  path: "/search",
});

export type SearchPageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

export default function SearchPage({ searchParams }: SearchPageProps) {
  return (
    <div className="container-page py-8 md:py-10">
      <header className="mb-6 md:mb-8">
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">
          Search stays
        </p>
        <h1 className="mt-1 font-display text-3xl leading-tight tracking-tight md:text-4xl">
          Find your next stay
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
          Verified homes across India. Filter by dates, price, amenities and more —
          every total is in ₹ with fees included.
        </p>
      </header>
      <Suspense fallback={<SearchResultsSkeleton />}>
        <SearchContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
