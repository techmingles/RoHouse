import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getPageTokens } from "@/components/search/search-pagination";
import { adminListingsHref } from "@/lib/admin/list-url";
import type { AdminListingListResult } from "@/lib/admin/listings";
import type { AdminListingQuery } from "@/lib/validation/admin";
import { cn } from "@/lib/utils";

const PAGE_LINK =
  "inline-flex size-8 items-center justify-center rounded-lg text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

/** Server-rendered pagination for the admin listings table. */
export function ListingsPagination({
  query,
  meta,
}: {
  query: AdminListingQuery;
  meta: AdminListingListResult["meta"];
}) {
  if (meta.total === 0) return null;

  const from = (meta.page - 1) * meta.perPage + 1;
  const to = Math.min(meta.total, meta.page * meta.perPage);
  const tokens = getPageTokens(meta.page, meta.totalPages);
  const prevHref =
    meta.page > 1 ? adminListingsHref({ ...query, page: meta.page - 1 }) : null;
  const nextHref =
    meta.page < meta.totalPages
      ? adminListingsHref({ ...query, page: meta.page + 1 })
      : null;

  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">
        Showing <span className="font-medium text-foreground">{from}</span>–
        <span className="font-medium text-foreground">{to}</span> of{" "}
        <span className="font-medium text-foreground">{meta.total}</span>{" "}
        {meta.total === 1 ? "listing" : "listings"}
      </p>

      {meta.totalPages > 1 ? (
        <nav aria-label="Listings pagination" className="flex items-center gap-1">
          {prevHref ? (
            <Link
              href={prevHref}
              scroll={false}
              aria-label="Previous page"
              className={cn(
                PAGE_LINK,
                "border border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
          ) : (
            <span
              role="link"
              aria-disabled="true"
              aria-label="Previous page"
              className={cn(
                PAGE_LINK,
                "cursor-not-allowed border border-border bg-card text-muted-foreground opacity-50",
              )}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </span>
          )}

          {tokens.map((token, index) =>
            token === "ellipsis" ? (
              <span
                key={`ellipsis-${index}`}
                className="px-1 text-sm text-muted-foreground"
                aria-hidden
              >
                …
              </span>
            ) : (
              <Link
                key={token}
                href={adminListingsHref({ ...query, page: token })}
                scroll={false}
                aria-label={`Page ${token}`}
                aria-current={token === meta.page ? "page" : undefined}
                className={cn(
                  PAGE_LINK,
                  token === meta.page
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {token}
              </Link>
            ),
          )}

          {nextHref ? (
            <Link
              href={nextHref}
              scroll={false}
              aria-label="Next page"
              className={cn(
                PAGE_LINK,
                "border border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : (
            <span
              role="link"
              aria-disabled="true"
              aria-label="Next page"
              className={cn(
                PAGE_LINK,
                "cursor-not-allowed border border-border bg-card text-muted-foreground opacity-50",
              )}
            >
              <ChevronRight className="size-4" aria-hidden />
            </span>
          )}
        </nav>
      ) : null}
    </div>
  );
}
