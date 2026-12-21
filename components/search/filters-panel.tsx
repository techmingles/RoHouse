"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { ListingSearchInput } from "@/lib/validation/listings";
import type { SearchFacets } from "@/lib/search-facets";
import { cn } from "@/lib/utils";
import { FilterForm } from "@/components/search/filter-form";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export type FiltersProps = {
  query: ListingSearchInput;
  facets: SearchFacets;
  filterCount: number;
};

/** Desktop filter sidebar: sticky under the header, scrolls on its own. */
export function FilterSidebar({ query, facets, filterCount }: FiltersProps) {
  return (
    <aside className="hidden lg:block" aria-label="Filters">
      <div className="sticky top-24 max-h-[calc(100vh-7rem)] [scrollbar-width:thin] overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">Filters</h2>
          {filterCount > 0 && (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
              {filterCount} active
            </span>
          )}
        </div>
        <FilterForm query={query} facets={facets} variant="sidebar" />
      </div>
    </aside>
  );
}

/**
 * Mobile filters: "Filters (N)" pill that opens a full-height sheet with the
 * same shared FilterForm and a live "Show N stays" button.
 */
export function MobileFilters({ query, facets, filterCount }: FiltersProps) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:hidden",
            filterCount > 0
              ? "border-primary/40 bg-primary-soft text-foreground"
              : "border-border bg-card text-foreground hover:bg-muted",
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filters{filterCount > 0 ? ` (${filterCount})` : ""}
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        showCloseButton
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="border-b border-border p-4 pr-12">
          <SheetTitle className="text-lg font-semibold">Filters</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            Refine stays by price, property type, rooms and amenities.
          </SheetDescription>
        </SheetHeader>
        <FilterForm
          query={query}
          facets={facets}
          variant="sheet"
          onApplied={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
