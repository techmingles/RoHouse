"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowUpDown } from "lucide-react";
import {
  LISTING_SORTS,
  type ListingSearchInput,
  type ListingSort,
} from "@/lib/validation/listings";
import { buildSearchHref } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SORT_LABELS: Record<ListingSort, string> = {
  recommended: "Recommended",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  newest: "Newest first",
  rating: "Top rated",
};

const SORT_OPTIONS: ReadonlyArray<{ value: ListingSort; label: string }> =
  LISTING_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }));

/** Sort dropdown: writes `sort` to the URL (resets to page 1) and preserves filters. */
export function SortSelect({
  query,
  className,
}: {
  query: ListingSearchInput;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className={cn("flex items-center gap-2", className)} data-pending={pending}>
      <ArrowUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <label htmlFor="search-sort" className="sr-only">
        Sort results
      </label>
      <Select
        value={query.sort}
        onValueChange={(value) => {
          const next = value as ListingSort;
          if (next === query.sort) return;
          startTransition(() => {
            router.push(buildSearchHref(query, { sort: next }), { scroll: false });
          });
        }}
      >
        <SelectTrigger
          id="search-sort"
          aria-label="Sort results"
          className="h-10 min-w-40 rounded-xl border-border bg-card px-3 text-sm font-medium text-foreground"
        >
          <SelectValue>{SORT_LABELS[query.sort]}</SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          {SORT_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
