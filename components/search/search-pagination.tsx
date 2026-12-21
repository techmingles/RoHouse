import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ListingSearchInput } from "@/lib/validation/listings";
import type { ListingSearchResult } from "@/lib/search-listings";
import { buildSearchHref } from "@/lib/search-params";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * Compact page list: first, last, current ± 1, with neighbouring pages filled in
 * near either end and "ellipsis" tokens for larger gaps.
 */
export function getPageTokens(
  page: number,
  totalPages: number,
): Array<number | "ellipsis"> {
  if (totalPages <= 1) return totalPages === 1 ? [1] : [];
  const wanted = new Set<number>([1, totalPages, page - 1, page, page + 1]);
  if (page <= 2) {
    wanted.add(2);
    wanted.add(3);
  }
  if (page >= totalPages - 1) {
    wanted.add(totalPages - 1);
    wanted.add(totalPages - 2);
  }
  const sorted = [...wanted]
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);
  const tokens: Array<number | "ellipsis"> = [];
  let previous: number | null = null;
  for (const n of sorted) {
    if (previous !== null) {
      if (n - previous === 2) tokens.push(previous + 1);
      else if (n - previous > 2) tokens.push("ellipsis");
    }
    tokens.push(n);
    previous = n;
  }
  return tokens;
}

function PageLink({
  href,
  label,
  rel,
  children,
}: {
  href: string | null;
  label: string;
  rel?: "prev" | "next";
  children: ReactNode;
}) {
  if (!href) {
    return (
      <span
        aria-disabled="true"
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "h-10 cursor-not-allowed gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-medium text-muted-foreground opacity-50",
        )}
      >
        {children}
      </span>
    );
  }
  return (
    <Link
      href={href}
      rel={rel}
      aria-label={label}
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "h-10 gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}

/** Server-rendered pagination links that preserve every active filter in the URL. */
export function SearchPagination({
  query,
  meta,
}: {
  query: ListingSearchInput;
  meta: ListingSearchResult["meta"];
}) {
  const { page, totalPages, total, perPage } = meta;
  if (totalPages <= 1) return null;

  const tokens = getPageTokens(page, totalPages);
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  return (
    <nav
      aria-label="Search results pages"
      className="mt-12 flex flex-col items-center gap-3"
    >
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <PageLink
          href={page > 1 ? buildSearchHref(query, { page: page - 1 }) : null}
          label="Previous page"
          rel="prev"
        >
          <ChevronLeft className="size-4" aria-hidden />
          <span className="hidden sm:inline">Previous</span>
        </PageLink>

        {tokens.map((token, index) =>
          token === "ellipsis" ? (
            <span
              key={`ellipsis-${index}`}
              className="px-1.5 text-sm text-muted-foreground"
              aria-hidden
            >
              …
            </span>
          ) : (
            <Link
              key={token}
              href={buildSearchHref(query, { page: token })}
              aria-label={`Page ${token}`}
              aria-current={token === page ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: token === page ? "default" : "ghost" }),
                "size-10 rounded-xl text-sm font-medium tabular-nums",
                token !== page &&
                  "border border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              {token}
            </Link>
          ),
        )}

        <PageLink
          href={page < totalPages ? buildSearchHref(query, { page: page + 1 }) : null}
          label="Next page"
          rel="next"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="size-4" aria-hidden />
        </PageLink>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        Showing {from}–{to} of {total} {total === 1 ? "stay" : "stays"} · Page {page} of{" "}
        {totalPages}
      </p>
    </nav>
  );
}
