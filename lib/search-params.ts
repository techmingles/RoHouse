import {
  listingSearchSchema,
  searchParamsToObject,
  type ListingSearchInput,
} from "@/lib/validation/listings";
import { formatDateRangeIST, formatINR, nightsBetween } from "@/lib/utils";
import { formatGuestsLabel } from "@/lib/guests";
import { propertyTypeLabel } from "@/lib/listing-labels";

/** Default page size for /search and GET /api/listings (spec: 24). */
export const DEFAULT_PER_PAGE = 24;

/** The shape Next.js passes to `page` as `searchParams`. */
export type SearchParamsRecord = Record<string, string | string[] | undefined>;

export type SearchQueryIssue = { path: string; message: string };

export type ParseSearchQueryResult =
  { ok: true; query: ListingSearchInput } | { ok: false; issues: SearchQueryIssue[] };

const CSV_KEYS = new Set(["amenities", "type"]);

/** Query string fields owned by the the results-page search bar (not the filter panel). */
const SEARCH_BAR_KEYS = [
  "destination",
  "checkIn",
  "checkOut",
  "adults",
  "children",
  "infants",
  "page",
];

/**
 * Convert Next.js `searchParams` (which may contain arrays) into a URLSearchParams
 * the shared zod schema can parse. CSV fields accept repeated params; others use the first.
 */
export function recordToSearchParams(record: SearchParamsRecord): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      const values = value.filter(
        (entry): entry is string => typeof entry === "string",
      );
      if (values.length === 0) continue;
      params.set(key, CSV_KEYS.has(key) ? values.join(",") : (values[0] ?? ""));
    } else {
      params.set(key, value);
    }
  }
  return params;
}

/** Parse and validate `/search` query params with the same schema as the public API. */
export function parseSearchQuery(record: SearchParamsRecord): ParseSearchQueryResult {
  const raw = searchParamsToObject(recordToSearchParams(record));
  const parsed = listingSearchSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    };
  }
  return { ok: true, query: parsed.data };
}

/**
 * Canonical URLSearchParams for a parsed query: defaults are omitted, amenities and
 * property types are de-duplicated and sorted, so equivalent searches share one URL.
 */
export function buildSearchParams(query: ListingSearchInput): URLSearchParams {
  const params = new URLSearchParams();

  const destination = query.destination?.trim();
  if (destination) params.set("destination", destination);

  if (query.checkIn && query.checkOut) {
    params.set("checkIn", query.checkIn);
    params.set("checkOut", query.checkOut);
  }

  if (query.adults !== 1) params.set("adults", String(query.adults));
  if (query.children > 0) params.set("children", String(query.children));
  if (query.infants > 0) params.set("infants", String(query.infants));

  if (query.minPrice !== undefined) params.set("minPrice", String(query.minPrice));
  if (query.maxPrice !== undefined) params.set("maxPrice", String(query.maxPrice));

  const amenities = Array.from(new Set(query.amenities)).sort();
  if (amenities.length > 0) params.set("amenities", amenities.join(","));

  const types = Array.from(
    new Set(query.type.map((type) => type.toUpperCase())),
  ).sort();
  if (types.length > 0) params.set("type", types.join(","));

  if (query.bedrooms !== undefined) params.set("bedrooms", String(query.bedrooms));
  if (query.bathrooms !== undefined) params.set("bathrooms", String(query.bathrooms));
  if (query.sort !== "recommended") params.set("sort", query.sort);
  if (query.perPage !== DEFAULT_PER_PAGE) params.set("perPage", String(query.perPage));
  if (query.page > 1) params.set("page", String(query.page));

  return params;
}

/**
 * Build a `/search` href from the current query plus overrides.
 * Any change other than `page` resets pagination to page 1.
 */
export function buildSearchHref(
  query: ListingSearchInput,
  overrides: Partial<ListingSearchInput> = {},
): string {
  const overrideKeys = Object.keys(overrides);
  const changesCriteria = overrideKeys.some((key) => key !== "page");
  const merged: ListingSearchInput = {
    ...query,
    ...overrides,
    page:
      changesCriteria && overrides.page === undefined
        ? 1
        : (overrides.page ?? query.page),
  };
  const qs = buildSearchParams(merged).toString();
  return qs ? `/search?${qs}` : "/search";
}

/**
 * Filter/sort params the results-page search bar should carry over when the guest
 * edits destination, dates or guests. (Search fields and `page` are excluded.)
 */
export function getPreservedSearchParams(
  query: ListingSearchInput,
): Record<string, string> {
  const params = buildSearchParams(query);
  for (const key of SEARCH_BAR_KEYS) params.delete(key);
  return Object.fromEntries(params.entries());
}

/** Number of active sidebar filters shown on the mobile "Filters (N)" pill. */
export function countSidebarFilters(query: ListingSearchInput): number {
  let count = 0;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) count += 1;
  count += query.type.length;
  if (query.bedrooms !== undefined) count += 1;
  if (query.bathrooms !== undefined) count += 1;
  count += query.amenities.length;
  return count;
}

export type SearchChip = {
  id: string;
  label: string;
  /** e.g. "Remove Goa filter" for the chip's link. */
  removeLabel: string;
  href: string;
};

export type EmptyStateAction = {
  id: string;
  label: string;
  href: string;
};

/** Removable chips describing every active search criterion, in display order. */
export function getSearchChips(
  query: ListingSearchInput,
  amenityLabels: Record<string, string> = {},
): SearchChip[] {
  const chips: SearchChip[] = [];
  const add = (id: string, label: string, overrides: Partial<ListingSearchInput>) => {
    chips.push({
      id,
      label,
      removeLabel: `Remove ${label} filter`,
      href: buildSearchHref(query, overrides),
    });
  };

  const destination = query.destination?.trim();
  if (destination) add("destination", destination, { destination: undefined });

  if (query.checkIn && query.checkOut) {
    add("dates", formatDateRangeIST(query.checkIn, query.checkOut), {
      checkIn: undefined,
      checkOut: undefined,
    });
  }

  if (query.adults !== 1 || query.children > 0 || query.infants > 0) {
    add(
      "guests",
      formatGuestsLabel({
        adults: query.adults,
        children: query.children,
        infants: query.infants,
      }),
      { adults: 1, children: 0, infants: 0 },
    );
  }

  const { minPrice, maxPrice } = query;
  if (minPrice !== undefined || maxPrice !== undefined) {
    const requested =
      minPrice !== undefined && maxPrice !== undefined
        ? `${formatINR(minPrice * 100)} – ${formatINR(maxPrice * 100)}`
        : maxPrice !== undefined
          ? `Up to ${formatINR(maxPrice * 100)}`
          : `From ${formatINR((minPrice ?? 0) * 100)}`;
    add("price", `${requested} / night`, { minPrice: undefined, maxPrice: undefined });
  }

  for (const type of query.type) {
    add(`type-${type}`, propertyTypeLabel(type), {
      type: query.type.filter((entry) => entry !== type),
    });
  }

  if (query.bedrooms !== undefined) {
    add(
      "bedrooms",
      `${query.bedrooms}+ ${query.bedrooms === 1 ? "bedroom" : "bedrooms"}`,
      { bedrooms: undefined },
    );
  }

  if (query.bathrooms !== undefined) {
    add(
      "bathrooms",
      `${query.bathrooms}+ ${query.bathrooms === 1 ? "bathroom" : "bathrooms"}`,
      { bathrooms: undefined },
    );
  }

  for (const key of query.amenities) {
    add(`amenity-${key}`, amenityLabels[key] ?? key, {
      amenities: query.amenities.filter((entry) => entry !== key),
    });
  }

  return chips;
}

/** One-click relaxations offered on the empty-results state. */
export function getEmptyStateActions(query: ListingSearchInput): EmptyStateAction[] {
  const actions: EmptyStateAction[] = [];

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    actions.push({
      id: "price",
      label: "Remove price filter",
      href: buildSearchHref(query, { minPrice: undefined, maxPrice: undefined }),
    });
  }
  if (query.amenities.length > 0) {
    actions.push({
      id: "amenities",
      label: "Remove amenities",
      href: buildSearchHref(query, { amenities: [] }),
    });
  }
  if (query.type.length > 0) {
    actions.push({
      id: "type",
      label: "Remove property type",
      href: buildSearchHref(query, { type: [] }),
    });
  }
  if (query.bedrooms !== undefined || query.bathrooms !== undefined) {
    actions.push({
      id: "rooms",
      label: "Clear room filters",
      href: buildSearchHref(query, { bedrooms: undefined, bathrooms: undefined }),
    });
  }
  if (query.checkIn && query.checkOut) {
    actions.push({
      id: "dates",
      label: "Search without dates",
      href: buildSearchHref(query, { checkIn: undefined, checkOut: undefined }),
    });
  }
  if (query.destination?.trim()) {
    actions.push({
      id: "destination",
      label: "Search all destinations",
      href: buildSearchHref(query, { destination: undefined }),
    });
  }

  return actions.slice(0, 4);
}

/** Header summary parts, e.g. destination "Goa", dates "12–17 Jun 2027", guests "2 guests". */
export function getSearchSummary(query: ListingSearchInput): {
  destination?: string;
  dates?: string;
  nights?: number;
  guests: string;
} {
  const destination = query.destination?.trim() || undefined;
  const hasDates = Boolean(query.checkIn && query.checkOut);
  const dates =
    hasDates && query.checkIn && query.checkOut
      ? formatDateRangeIST(query.checkIn, query.checkOut)
      : undefined;
  const nights =
    hasDates && query.checkIn && query.checkOut
      ? nightsBetween(query.checkIn, query.checkOut)
      : undefined;
  return {
    destination,
    dates,
    nights: nights !== undefined && Number.isFinite(nights) ? nights : undefined,
    guests: formatGuestsLabel({
      adults: query.adults,
      children: query.children,
      infants: query.infants,
    }),
  };
}
