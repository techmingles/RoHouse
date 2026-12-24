import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { SearchX, Users } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { GuestsFilters } from "@/components/admin/guests-filters";
import { GuestsPagination } from "@/components/admin/guests-pagination";
import { GuestsTable } from "@/components/admin/guests-table";
import { buttonVariants } from "@/components/ui/button";
import { listAdminGuests } from "@/lib/admin/guests";
import { parseAdminGuestQuery } from "@/lib/validation/admin-bookings";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Guests",
  description: "View RoHouse guests and their stays.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AdminGuestsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<GuestsSkeleton />}>
      <GuestsContent searchParams={searchParams} />
    </Suspense>
  );
}

function GuestsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-4 w-20 animate-pulse rounded bg-muted" />
        <div className="h-9 w-40 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted" />
      </div>
      <div className="h-[68px] animate-pulse rounded-xl bg-muted" />
      <div className="h-[420px] animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

async function GuestsContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  // searchParams was awaited above; mark dynamic IO before Prisma reads.
  await io();
  const query = parseAdminGuestQuery(params);
  const { data, meta } = await listAdminGuests(query);
  const hasQuery = query.q.length > 0;

  return (
    <div>
      <AdminPageHeader
        eyebrow="People"
        title="Guests"
        description="Every guest who has booked a RoHouse stay, built automatically from bookings and joined with registered accounts. Search by name, email or mobile number."
      />

      <GuestsFilters query={query} />

      {data.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            {hasQuery ? (
              <SearchX className="size-5" aria-hidden />
            ) : (
              <Users className="size-5" aria-hidden />
            )}
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            {hasQuery ? "No guests match that search" : "No guests yet"}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {hasQuery
              ? `We couldn't find a guest matching “${query.q}”. Try a different name, email or mobile number.`
              : "Guest profiles appear here automatically as soon as the first booking is created."}
          </p>
          {hasQuery ? (
            <Link
              href="/admin/guests"
              className={cn(buttonVariants({ variant: "outline" }), "mt-5 h-9 px-4")}
            >
              Clear search
            </Link>
          ) : (
            <Link
              href="/admin/bookings"
              className={cn(buttonVariants({ variant: "outline" }), "mt-5 h-9 px-4")}
            >
              Go to bookings
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <GuestsTable guests={data} />
          <GuestsPagination query={query} meta={meta} />
        </div>
      )}
    </div>
  );
}
