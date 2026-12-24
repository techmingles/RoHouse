import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { CalendarX, SearchX } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { BookingsFilters } from "@/components/admin/bookings-filters";
import { BookingsPagination } from "@/components/admin/bookings-pagination";
import { BookingsTable } from "@/components/admin/bookings-table";
import { NewBookingButton } from "@/components/admin/new-booking-button";
import { buttonVariants } from "@/components/ui/button";
import { listAdminBookings } from "@/lib/admin/bookings";
import { parseAdminBookingQuery } from "@/lib/validation/admin-bookings";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Bookings",
  description: "Review, confirm and manage RoHouse bookings.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AdminBookingsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<BookingsSkeleton />}>
      <BookingsContent searchParams={searchParams} />
    </Suspense>
  );
}

function BookingsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="h-4 w-24 animate-pulse rounded bg-muted" />
          <div className="h-9 w-44 animate-pulse rounded bg-muted" />
        </div>
        <div className="h-10 w-36 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="h-[112px] animate-pulse rounded-xl bg-muted" />
      <div className="h-[420px] animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

async function BookingsContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  // searchParams was awaited above; mark dynamic IO before Prisma reads.
  await io();
  const query = parseAdminBookingQuery(params);
  const { data, meta, counts, listings } = await listAdminBookings(query);
  const hasFilters =
    query.status !== "ALL" ||
    query.paymentStatus !== "ALL" ||
    Boolean(query.listingId || query.from || query.to || query.q);

  return (
    <div>
      <AdminPageHeader
        eyebrow="Reservations"
        title="Bookings"
        description="Search every stay, confirm pending holds, modify dates and cancel with a clear audit trail. Public availability updates immediately."
        actions={<NewBookingButton listings={listings} />}
      />

      <BookingsFilters query={query} counts={counts} listings={listings} />

      {data.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            {hasFilters ? (
              <SearchX className="size-5" aria-hidden />
            ) : (
              <CalendarX className="size-5" aria-hidden />
            )}
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            {hasFilters ? "No bookings match these filters" : "No bookings yet"}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {hasFilters
              ? "Try a different search, status, payment or date range — or clear the filters to see every booking."
              : "Guest bookings will appear here as soon as they are created. You can also add a manual booking."}
          </p>
          {hasFilters ? (
            <Link
              href="/admin/bookings"
              className={cn(buttonVariants({ variant: "outline" }), "mt-5 h-9 px-4")}
            >
              Clear filters
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <BookingsTable rows={data} />
          <BookingsPagination query={query} meta={meta} />
        </div>
      )}
    </div>
  );
}
