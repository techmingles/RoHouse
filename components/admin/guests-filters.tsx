"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { adminGuestsHref, type AdminGuestQuery } from "@/lib/validation/admin-bookings";

/**
 * Guests search bar: debounced, URL-synced `q` filter. Typing resets the page
 * to 1; clearing restores the full directory.
 */
export function GuestsFilters({ query }: { query: AdminGuestQuery }) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);
  const lastRequestedRef = useRef(query.q);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === query.q || trimmed === lastRequestedRef.current) return;
    const timer = setTimeout(() => {
      lastRequestedRef.current = trimmed;
      router.push(adminGuestsHref({ ...query, q: trimmed, page: 1 }), {
        scroll: false,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [search, query, router]);

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <label htmlFor="admin-guests-search" className="sr-only">
            Search guests
          </label>
          <Input
            id="admin-guests-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, email or mobile number"
            className="h-9 pr-8 pl-9 [&::-webkit-search-cancel-button]:hidden"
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
        {query.q ? (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              lastRequestedRef.current = "";
              router.push("/admin/guests", { scroll: false });
            }}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="size-3.5" aria-hidden />
            Clear search
          </button>
        ) : null}
      </div>
    </div>
  );
}
