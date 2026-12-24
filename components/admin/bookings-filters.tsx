"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpDown, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  adminBookingsHref,
  type AdminBookingQuery,
} from "@/lib/validation/admin-bookings";
import type {
  AdminBookingCounts,
  AdminBookingListingOption,
} from "@/lib/admin/bookings";
import { cn } from "@/lib/utils";

type StatusTab = {
  value: AdminBookingQuery["status"];
  label: string;
  countKey: keyof AdminBookingCounts;
};

const STATUS_TABS: StatusTab[] = [
  { value: "ALL", label: "All", countKey: "all" },
  { value: "PENDING", label: "Pending", countKey: "pending" },
  { value: "CONFIRMED", label: "Confirmed", countKey: "confirmed" },
  { value: "COMPLETED", label: "Completed", countKey: "completed" },
  { value: "CANCELLED", label: "Cancelled", countKey: "cancelled" },
];

const PAYMENT_OPTIONS = [
  { value: "ALL", label: "All payments" },
  { value: "UNPAID", label: "Unpaid" },
  { value: "PAID", label: "Paid" },
  { value: "REFUNDED", label: "Refunded" },
  { value: "PARTIALLY_REFUNDED", label: "Partially refunded" },
  { value: "FAILED", label: "Failed" },
];

const SORT_OPTIONS: Array<{ value: AdminBookingQuery["sort"]; label: string }> = [
  { value: "created_desc", label: "Newest first" },
  { value: "created_asc", label: "Oldest first" },
  { value: "checkin_asc", label: "Check-in (soonest)" },
  { value: "checkin_desc", label: "Check-in (latest)" },
  { value: "total_desc", label: "Total (high to low)" },
  { value: "total_asc", label: "Total (low to high)" },
];

/**
 * Admin bookings filter bar: URL-synced status tabs with counts, debounced
 * search, payment/listing/sort selects, stay date range and Clear filters.
 */
export function BookingsFilters({
  query,
  counts,
  listings,
}: {
  query: AdminBookingQuery;
  counts: AdminBookingCounts;
  listings: AdminBookingListingOption[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);
  const lastRequestedRef = useRef(query.q);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === query.q || trimmed === lastRequestedRef.current) return;
    const timer = setTimeout(() => {
      lastRequestedRef.current = trimmed;
      router.push(adminBookingsHref({ ...query, q: trimmed, page: 1 }), {
        scroll: false,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [search, query, router]);

  const hasFilters =
    query.status !== "ALL" ||
    query.paymentStatus !== "ALL" ||
    Boolean(query.listingId || query.from || query.to || query.q);

  function push(patch: Partial<AdminBookingQuery>) {
    router.push(adminBookingsHref({ ...query, ...patch, page: 1 }), {
      scroll: false,
    });
  }

  function clearFilters() {
    setSearch("");
    lastRequestedRef.current = "";
    router.push("/admin/bookings", { scroll: false });
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-1"
            role="group"
            aria-label="Filter bookings by status"
          >
            {STATUS_TABS.map((tab) => {
              const active = query.status === tab.value;
              return (
                <Link
                  key={tab.value}
                  href={adminBookingsHref({ ...query, status: tab.value, page: 1 })}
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

          <div className="relative sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <label htmlFor="admin-bookings-search" className="sr-only">
              Search bookings
            </label>
            <Input
              id="admin-bookings-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Reference, guest, email, phone or stay"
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
        </div>

        <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Select
              value={query.paymentStatus}
              onValueChange={(value) =>
                push({ paymentStatus: value as AdminBookingQuery["paymentStatus"] })
              }
            >
              <SelectTrigger
                aria-label="Filter by payment status"
                className="h-9 w-full border-input bg-transparent text-sm sm:w-[150px]"
              >
                <SelectValue placeholder="All payments" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={query.listingId || "ALL"}
              onValueChange={(value) =>
                push({ listingId: value === "ALL" ? "" : value })
              }
            >
              <SelectTrigger
                aria-label="Filter by stay"
                className="h-9 w-full border-input bg-transparent text-sm sm:w-[200px]"
              >
                <SelectValue placeholder="All stays" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All stays</SelectItem>
                {listings.map((listing) => (
                  <SelectItem key={listing.id} value={listing.id}>
                    {listing.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={query.sort}
              onValueChange={(value) =>
                push({ sort: value as AdminBookingQuery["sort"] })
              }
            >
              <SelectTrigger
                aria-label="Sort bookings"
                className="h-9 w-full border-input bg-transparent text-sm sm:w-[175px]"
              >
                <ArrowUpDown className="size-3.5 text-muted-foreground" aria-hidden />
                <SelectValue placeholder="Newest first" />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="bookings-filter-from"
                className="text-xs font-medium text-muted-foreground"
              >
                From
              </label>
              <Input
                id="bookings-filter-from"
                type="date"
                value={query.from}
                max={query.to || undefined}
                onChange={(event) => push({ from: event.target.value })}
                className="h-9 w-[140px] text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="bookings-filter-to"
                className="text-xs font-medium text-muted-foreground"
              >
                To
              </label>
              <Input
                id="bookings-filter-to"
                type="date"
                value={query.to}
                min={query.from || undefined}
                onChange={(event) => push({ to: event.target.value })}
                className="h-9 w-[140px] text-sm"
              />
            </div>
          </div>

          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:ml-auto"
            >
              <X className="size-3.5" aria-hidden />
              Clear filters
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
