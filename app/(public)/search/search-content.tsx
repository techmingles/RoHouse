import Link from "next/link";
import { AlertTriangle, Compass, MapPin, SearchX, X } from "lucide-react";
import type { SearchParamsRecord, SearchQueryIssue } from "@/lib/search-params";
import {
  buildSearchHref,
  buildSearchParams,
  countSidebarFilters,
  getEmptyStateActions,
  getPreservedSearchParams,
  getSearchChips,
  getSearchSummary,
  parseSearchQuery,
} from "@/lib/search-params";
import { getSearchFacets } from "@/lib/search-facets";
import { searchListings } from "@/lib/search-listings";
import { LAUNCH_CITIES } from "@/lib/constants";
import { SearchBar } from "@/components/search/search-bar";
import { FilterSidebar, MobileFilters } from "@/components/search/filters-panel";
import { SortSelect } from "@/components/search/sort-select";
import { SearchPagination } from "@/components/search/search-pagination";
import {
  ListingCard,
  type ListingCardAmenityMeta,
} from "@/components/listing/listing-card";

const chipLinkClass =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1";

function stayWord(count: number): string {
  return count === 1 ? "stay" : "stays";
}

/**
 * Streamed results region for /search. Awaits `searchParams` so the static
 * shell (header + skeleton) can prerender, parses the URL with the same zod
 * schema as GET /api/listings, then queries listings + cached facets.
 */
export async function SearchContent({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolvedParams = await searchParams;
  const parsed = parseSearchQuery(resolvedParams);

  if (!parsed.ok) {
    return <SearchQueryError issues={parsed.issues} />;
  }

  const query = parsed.query;
  const [result, facets] = await Promise.all([
    searchListings(query),
    getSearchFacets(),
  ]);

  const { data, meta } = result;
  const summary = getSearchSummary(query);
  const amenityLabels: Record<string, string> = {};
  const amenityMeta: ListingCardAmenityMeta = {};
  for (const amenity of facets.amenities) {
    amenityLabels[amenity.key] = amenity.label;
    amenityMeta[amenity.key] = { label: amenity.label, icon: amenity.icon };
  }

  const chips = getSearchChips(query, amenityLabels);
  const filterCount = countSidebarFilters(query);
  const preservedParams = getPreservedSearchParams(query);
  const queryKey = buildSearchParams(query).toString();
  // Page changes should not remount the search bar (it only mirrors search fields).
  const barKey = buildSearchParams({ ...query, page: 1 }).toString();
  const hasDates = Boolean(query.checkIn && query.checkOut);
  const outOfRange = data.length === 0 && meta.total > 0;

  const subtitleParts = [
    summary.dates,
    summary.nights !== undefined
      ? `${summary.nights} ${summary.nights === 1 ? "night" : "nights"}`
      : undefined,
    summary.guests,
  ].filter((part): part is string => Boolean(part));
  if (!hasDates) subtitleParts.push("Add dates for live totals");

  return (
    <div>
      <SearchBar
        key={`bar-${barKey}`}
        variant="results"
        initialValues={{
          destination: query.destination,
          checkIn: query.checkIn,
          checkOut: query.checkOut,
          adults: query.adults,
          children: query.children,
          infants: query.infants,
        }}
        preserveParams={preservedParams}
      />

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <FilterSidebar
          key={`sidebar-${queryKey}`}
          query={query}
          facets={facets}
          filterCount={filterCount}
        />

        <section aria-label="Search results" className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div aria-live="polite">
              <h2 className="font-display text-2xl leading-tight text-foreground md:text-3xl">
                {meta.total} {stayWord(meta.total)}
                {summary.destination ? ` in ${summary.destination}` : ""}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {subtitleParts.join(" · ")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <MobileFilters
                key={`filters-${queryKey}`}
                query={query}
                facets={facets}
                filterCount={filterCount}
              />
              <SortSelect query={query} />
            </div>
          </div>

          {chips.length > 0 && (
            <div
              className="mt-5 flex flex-wrap items-center gap-2"
              aria-label="Active filters"
            >
              {chips.map((chip) => (
                <Link
                  key={chip.id}
                  href={chip.href}
                  aria-label={chip.removeLabel}
                  className={chipLinkClass}
                >
                  {chip.label}
                  <X className="size-3.5 text-muted-foreground" aria-hidden />
                </Link>
              ))}
              <Link
                href="/search"
                className="ml-1 rounded-md px-1.5 py-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
              >
                Clear all
              </Link>
            </div>
          )}

          {outOfRange ? (
            <PageOutOfRange
              page={query.page}
              total={meta.total}
              backHref={buildSearchHref(query, { page: 1 })}
            />
          ) : data.length === 0 ? (
            <SearchEmptyState
              destination={summary.destination}
              actions={getEmptyStateActions(query)}
              hasFilters={chips.length > 0}
            />
          ) : (
            <>
              <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                {data.map((item, index) => {
                  const stay =
                    item.nights !== undefined && item.totalPaise !== undefined
                      ? { nights: item.nights, totalPaise: item.totalPaise }
                      : null;
                  return (
                    <ListingCard
                      key={item.id}
                      listing={item}
                      priority={index < 3}
                      stay={stay}
                      promptDates={stay === null}
                      amenityMeta={amenityMeta}
                    />
                  );
                })}
              </div>
              <SearchPagination query={query} meta={meta} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function SearchQueryError({ issues }: { issues: SearchQueryIssue[] }) {
  return (
    <section
      role="alert"
      aria-label="Invalid search filters"
      className="rounded-2xl border border-destructive/30 bg-card p-6 shadow-[var(--shadow-card)] md:p-8"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-2xl leading-tight text-foreground">
            We couldn&rsquo;t run that search
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Some of the filters in this link aren&rsquo;t valid. Fix the details below
            or start a fresh search.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-foreground">
            {issues.map((issue, index) => (
              <li key={`${issue.path}-${index}`} className="flex items-start gap-2.5">
                <span
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive"
                  aria-hidden
                />
                <span>
                  {issue.message}
                  {issue.path && (
                    <span className="text-muted-foreground"> ({issue.path})</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              href="/search"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Start a fresh search
            </Link>
            <Link
              href="/"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function PageOutOfRange({
  page,
  total,
  backHref,
}: {
  page: number;
  total: number;
  backHref: string;
}) {
  return (
    <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Compass className="size-6" aria-hidden />
      </span>
      <h3 className="mt-4 font-display text-2xl leading-tight text-foreground">
        That page is past the last result
      </h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        {total} {stayWord(total)} matched your search, but there&rsquo;s nothing on page{" "}
        {page}.
      </p>
      <Link
        href={backHref}
        className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        Back to page 1
      </Link>
    </div>
  );
}

function SearchEmptyState({
  destination,
  actions,
  hasFilters,
}: {
  destination?: string;
  actions: Array<{ id: string; label: string; href: string }>;
  hasFilters: boolean;
}) {
  return (
    <div className="mt-8 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
        <SearchX className="size-6" aria-hidden />
      </span>
      <h3 className="mt-4 font-display text-2xl leading-tight text-foreground">
        {destination
          ? `No stays in ${destination} match these filters`
          : "No stays match these filters"}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        Try relaxing a filter, changing your dates or guests, or exploring another
        destination.
      </p>

      {actions.length > 0 && (
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {actions.map((action) => (
            <Link key={action.id} href={action.href} className={chipLinkClass}>
              <X className="size-3.5 text-muted-foreground" aria-hidden />
              {action.label}
            </Link>
          ))}
        </div>
      )}

      {hasFilters && (
        <div className="mt-5">
          <Link
            href="/search"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Clear all filters
          </Link>
        </div>
      )}

      <div className="mx-auto mt-10 max-w-lg border-t border-border pt-6">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Popular destinations
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {LAUNCH_CITIES.map((city) => (
            <Link
              key={city.name}
              href={`/search?destination=${encodeURIComponent(city.name)}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
            >
              <MapPin className="size-3.5 text-primary" aria-hidden />
              {city.name}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
