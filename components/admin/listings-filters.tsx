"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminListingsHref } from "@/lib/admin/list-url";
import type { AdminListingCounts } from "@/lib/admin/listings";
import type { AdminListingQuery } from "@/lib/validation/admin";
import { cn } from "@/lib/utils";

type StatusTab = {
  value: AdminListingQuery["status"];
  label: string;
  countKey: keyof AdminListingCounts;
};

const STATUS_TABS: StatusTab[] = [
  { value: "ALL", label: "All", countKey: "all" },
  { value: "PUBLISHED", label: "Published", countKey: "published" },
  { value: "DRAFT", label: "Draft", countKey: "draft" },
  { value: "ARCHIVED", label: "Archived", countKey: "archived" },
];

/**
 * Admin listings filter bar: URL-synced status tabs with counts, debounced
 * search, city select and "Clear filters". The server page owns the data; this
 * component only writes the query string.
 */
export function ListingsFilters({
  query,
  cities,
  counts,
}: {
  query: AdminListingQuery;
  cities: string[];
  counts: AdminListingCounts;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);
  const lastRequestedRef = useRef(query.q);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === query.q || trimmed === lastRequestedRef.current) return;
    const timer = setTimeout(() => {
      lastRequestedRef.current = trimmed;
      router.push(adminListingsHref({ ...query, q: trimmed, page: 1 }), {
        scroll: false,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [search, query, router]);

  const cityOptions =
    query.city && !cities.includes(query.city) ? [query.city, ...cities] : cities;
  const hasFilters = Boolean(query.q || query.city) || query.status !== "ALL";

  function clearFilters() {
    setSearch("");
    lastRequestedRef.current = "";
    router.push("/admin/listings", { scroll: false });
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Filter listings by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = query.status === tab.value;
            return (
              <Link
                key={tab.value}
                href={adminListingsHref({ ...query, status: tab.value, page: 1 })}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                    active
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {counts[tab.countKey]}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative sm:w-60">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <label htmlFor="admin-listings-search" className="sr-only">
              Search listings
            </label>
            <Input
              id="admin-listings-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search title, city or slug"
              className="h-9 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
              autoComplete="off"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          <div className="relative sm:w-44">
            <MapPin
              className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Select
              value={query.city || "ALL"}
              onValueChange={(value) => {
                router.push(
                  adminListingsHref({
                    ...query,
                    city: value === "ALL" ? "" : value,
                    page: 1,
                  }),
                  { scroll: false },
                );
              }}
            >
              <SelectTrigger
                aria-label="Filter by city"
                className="h-9 w-full border-input bg-transparent pr-2 pl-8 text-sm"
              >
                <SelectValue placeholder="All cities" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="ALL">All cities</SelectItem>
                {cityOptions.map((city) => (
                  <SelectItem key={city} value={city}>
                    {city}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X className="size-3.5" aria-hidden />
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
