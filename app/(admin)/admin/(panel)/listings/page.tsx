import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { Building2, Plus, SearchX } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { ListingsFilters } from "@/components/admin/listings-filters";
import { ListingsPagination } from "@/components/admin/listings-pagination";
import { ListingsTable } from "@/components/admin/listings-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { listAdminListings } from "@/lib/admin/listings";
import { parseAdminListingQuery } from "@/lib/validation/admin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Listings",
  description: "Create, publish and manage RoHouse stays.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AdminListingsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<ListingsSkeleton />}>
      <ListingsContent searchParams={searchParams} />
    </Suspense>
  );
}

function ListingsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="h-4 w-20 animate-pulse rounded bg-muted" />
          <div className="h-9 w-44 animate-pulse rounded bg-muted" />
        </div>
        <div className="h-9 w-32 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="h-[68px] animate-pulse rounded-xl bg-muted" />
      <div className="h-[420px] animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

async function ListingsContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  // searchParams was awaited above; mark dynamic IO before Prisma reads.
  await io();
  const query = parseAdminListingQuery(params);
  const { data, meta, cities, counts } = await listAdminListings(query);
  const hasFilters = Boolean(query.q || query.city) || query.status !== "ALL";

  return (
    <div>
      <AdminPageHeader
        eyebrow="Inventory"
        title="Listings"
        description="Create, publish and manage every stay. Changes to published listings go live on the public site immediately."
        actions={
          <Button asChild size="lg">
            <Link href="/admin/listings/new">
              <Plus className="size-4" aria-hidden />
              New listing
            </Link>
          </Button>
        }
      />

      <ListingsFilters query={query} cities={cities} counts={counts} />

      {data.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            {hasFilters ? (
              <SearchX className="size-5" aria-hidden />
            ) : (
              <Building2 className="size-5" aria-hidden />
            )}
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            {hasFilters ? "No listings match these filters" : "No listings yet"}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {hasFilters
              ? "Try a different search, city or status tab, or clear the filters to see every listing."
              : "Create your first stay with the listing wizard. Drafts stay private until you publish them."}
          </p>
          <div className="mt-5">
            {hasFilters ? (
              <Link
                href="/admin/listings"
                className={cn(buttonVariants({ variant: "outline" }), "h-9 px-4")}
              >
                Clear filters
              </Link>
            ) : (
              <Button asChild size="lg">
                <Link href="/admin/listings/new">
                  <Plus className="size-4" aria-hidden />
                  New listing
                </Link>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <ListingsTable rows={data} />
          <ListingsPagination query={query} meta={meta} />
        </div>
      )}
    </div>
  );
}
