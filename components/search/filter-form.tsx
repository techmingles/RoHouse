"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import type { ListingSearchInput } from "@/lib/validation/listings";
import { PROPERTY_TYPES } from "@/lib/validation/listings";
import type { SearchFacets } from "@/lib/search-facets";
import { buildSearchHref, buildSearchParams } from "@/lib/search-params";
import { propertyTypeLabel } from "@/lib/listing-labels";
import { cn, formatINR } from "@/lib/utils";
import { AmenityIcon } from "@/components/listing/amenity-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";

type Draft = {
  /** Nightly price bounds in rupees (major units), always within [bounds.min, bounds.max]. */
  priceMin: number;
  priceMax: number;
  types: string[];
  bedrooms: number | null;
  bathrooms: number | null;
  amenities: string[];
};

const BEDROOM_OPTIONS = [1, 2, 3, 4] as const;
const BATHROOM_OPTIONS = [1, 2, 3] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getPriceBounds(query: ListingSearchInput, facets: SearchFacets) {
  const facetMin = facets.price.min;
  const facetMax = facets.price.max;
  return {
    min: Math.min(facetMin, query.minPrice ?? facetMin, query.maxPrice ?? facetMin),
    max: Math.max(facetMax, query.minPrice ?? facetMax, query.maxPrice ?? facetMax),
  };
}

function draftFromQuery(
  query: ListingSearchInput,
  bounds: { min: number; max: number },
): Draft {
  return {
    priceMin: clamp(query.minPrice ?? bounds.min, bounds.min, bounds.max),
    priceMax: clamp(query.maxPrice ?? bounds.max, bounds.min, bounds.max),
    types: [...query.type],
    bedrooms: query.bedrooms ?? null,
    bathrooms: query.bathrooms ?? null,
    amenities: [...query.amenities],
  };
}

/**
 * Translate draft filters into query overrides. A price end that sits on the
 * published facet bound is treated as "no limit" so the URL stays canonical.
 */
function draftToOverrides(
  draft: Draft,
  facets: SearchFacets,
): Partial<ListingSearchInput> {
  const facetMin = facets.price.min;
  const facetMax = facets.price.max;
  return {
    minPrice: draft.priceMin > facetMin ? draft.priceMin : undefined,
    maxPrice: draft.priceMax < facetMax ? draft.priceMax : undefined,
    type: [...draft.types].sort(),
    bedrooms: draft.bedrooms ?? undefined,
    bathrooms: draft.bathrooms ?? undefined,
    amenities: [...draft.amenities].sort(),
  };
}

export type FilterFormProps = {
  query: ListingSearchInput;
  facets: SearchFacets;
  /** "sidebar" renders the sticky desktop panel; "sheet" renders inside the mobile sheet. */
  variant: "sidebar" | "sheet";
  /** Called after navigating with the applied filters (closes the mobile sheet). */
  onApplied?: () => void;
};

/**
 * One filter form shared by the desktop sidebar and the mobile FilterSheet.
 * Callers remount it (via `key`) whenever the URL query changes so the draft
 * always starts from the applied URL state.
 */
export function FilterForm({ query, facets, variant, onApplied }: FilterFormProps) {
  const router = useRouter();
  const isSheet = variant === "sheet";
  const idPrefix = isSheet ? "sheet" : "sidebar";
  const bounds = useMemo(() => getPriceBounds(query, facets), [query, facets]);
  const baseline = useMemo(() => draftFromQuery(query, bounds), [query, bounds]);

  const [draft, setDraft] = useState<Draft>(() => baseline);
  const [minInput, setMinInput] = useState(() => String(baseline.priceMin));
  const [maxInput, setMaxInput] = useState(() => String(baseline.priceMax));

  const draftKey = JSON.stringify(draft);
  const dirty = draftKey !== JSON.stringify(baseline);
  const hasActiveFilters =
    query.minPrice !== undefined ||
    query.maxPrice !== undefined ||
    query.type.length > 0 ||
    query.bedrooms !== undefined ||
    query.bathrooms !== undefined ||
    query.amenities.length > 0;

  // Live result count for the mobile "Show N stays" button.
  const [countState, setCountState] = useState<{
    key: string;
    total: number | null;
  } | null>(null);

  useEffect(() => {
    if (!isSheet) return;
    const controller = new AbortController();
    const nextQuery: ListingSearchInput = {
      ...query,
      ...draftToOverrides(draft, facets),
      page: 1,
      perPage: 1,
    };
    const qs = buildSearchParams(nextQuery).toString();
    const url = qs ? `/api/listings?${qs}` : "/api/listings?perPage=1";

    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { meta?: { total?: number } };
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        const total = typeof body?.meta?.total === "number" ? body.meta.total : null;
        setCountState({ key: draftKey, total });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCountState({ key: draftKey, total: null });
      });

    return () => controller.abort();
  }, [isSheet, draft, draftKey, query, facets]);

  const liveCount = countState?.key === draftKey ? countState.total : null;

  function apply(next: Draft) {
    router.push(buildSearchHref(query, draftToOverrides(next, facets)), {
      scroll: false,
    });
    onApplied?.();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(draft);
  }

  function handleClear() {
    const cleared: Draft = {
      priceMin: bounds.min,
      priceMax: bounds.max,
      types: [],
      bedrooms: null,
      bathrooms: null,
      amenities: [],
    };
    setDraft(cleared);
    setMinInput(String(cleared.priceMin));
    setMaxInput(String(cleared.priceMax));
    apply(cleared);
  }

  function handleMinInput(raw: string) {
    setMinInput(raw);
    if (raw.trim() === "") {
      setDraft((current) => ({ ...current, priceMin: bounds.min }));
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      setDraft((current) => ({
        ...current,
        priceMin: clamp(Math.round(parsed), bounds.min, current.priceMax),
      }));
    }
  }

  function handleMaxInput(raw: string) {
    setMaxInput(raw);
    if (raw.trim() === "") {
      setDraft((current) => ({ ...current, priceMax: bounds.max }));
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      setDraft((current) => ({
        ...current,
        priceMax: clamp(Math.round(parsed), current.priceMin, bounds.max),
      }));
    }
  }

  function handleSliderChange(values: number[]) {
    const lo = values[0] ?? bounds.min;
    const hi = values[1] ?? bounds.max;
    setDraft((current) => ({ ...current, priceMin: lo, priceMax: hi }));
    setMinInput(String(lo));
    setMaxInput(String(hi));
  }

  function toggleType(type: string, checked: boolean) {
    setDraft((current) => ({
      ...current,
      types: checked
        ? Array.from(new Set([...current.types, type]))
        : current.types.filter((entry) => entry !== type),
    }));
  }

  function toggleAmenity(key: string) {
    setDraft((current) => ({
      ...current,
      amenities: current.amenities.includes(key)
        ? current.amenities.filter((entry) => entry !== key)
        : [...current.amenities, key],
    }));
  }

  const submitLabel = isSheet
    ? liveCount === null
      ? "Show stays"
      : `Show ${liveCount} ${liveCount === 1 ? "stay" : "stays"}`
    : "Apply filters";

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Filter stays"
      className={isSheet ? "flex min-h-0 flex-1 flex-col" : "flex flex-col"}
    >
      <div
        className={isSheet ? "flex-1 space-y-6 overflow-y-auto px-4 py-4" : "space-y-6"}
      >
        {/* Price */}
        <fieldset>
          <legend className="text-sm font-semibold text-foreground">Price range</legend>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Nightly rate, before fees
          </p>
          <div className="mt-4 px-1">
            <Slider
              min={bounds.min}
              max={bounds.max}
              step={facets.price.step}
              value={[draft.priceMin, draft.priceMax]}
              onValueChange={handleSliderChange}
              aria-label="Price range per night"
            />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <Label
                htmlFor={`${idPrefix}-min-price`}
                className="text-xs font-medium text-muted-foreground"
              >
                Minimum
              </Label>
              <div className="relative mt-1.5">
                <span
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground"
                  aria-hidden
                >
                  ₹
                </span>
                <Input
                  id={`${idPrefix}-min-price`}
                  type="number"
                  inputMode="numeric"
                  min={bounds.min}
                  max={bounds.max}
                  step={facets.price.step}
                  value={minInput}
                  onChange={(event) => handleMinInput(event.target.value)}
                  onBlur={() => setMinInput(String(draft.priceMin))}
                  className="h-10 bg-card pl-6 tabular-nums"
                />
              </div>
            </div>
            <div>
              <Label
                htmlFor={`${idPrefix}-max-price`}
                className="text-xs font-medium text-muted-foreground"
              >
                Maximum
              </Label>
              <div className="relative mt-1.5">
                <span
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground"
                  aria-hidden
                >
                  ₹
                </span>
                <Input
                  id={`${idPrefix}-max-price`}
                  type="number"
                  inputMode="numeric"
                  min={bounds.min}
                  max={bounds.max}
                  step={facets.price.step}
                  value={maxInput}
                  onChange={(event) => handleMaxInput(event.target.value)}
                  onBlur={() => setMaxInput(String(draft.priceMax))}
                  className="h-10 bg-card pl-6 tabular-nums"
                />
              </div>
            </div>
          </div>
          <p
            className="mt-2 text-xs text-muted-foreground tabular-nums"
            aria-live="polite"
          >
            {formatINR(draft.priceMin * 100)} – {formatINR(draft.priceMax * 100)} /
            night
          </p>
        </fieldset>

        {/* Property type */}
        <fieldset className="border-t border-border pt-5">
          <legend className="text-sm font-semibold text-foreground">
            Property type
          </legend>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
            {PROPERTY_TYPES.map((type) => {
              const id = `${idPrefix}-type-${type.toLowerCase()}`;
              return (
                <div key={type} className="flex items-center gap-2.5">
                  <Checkbox
                    id={id}
                    checked={draft.types.includes(type)}
                    onCheckedChange={(checked) => toggleType(type, checked === true)}
                  />
                  <Label htmlFor={id} className="cursor-pointer text-sm font-normal">
                    {propertyTypeLabel(type)}
                  </Label>
                </div>
              );
            })}
          </div>
        </fieldset>

        {/* Bedrooms */}
        <fieldset className="border-t border-border pt-5">
          <legend className="text-sm font-semibold text-foreground">Bedrooms</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            <PillButton
              pressed={draft.bedrooms === null}
              onClick={() => setDraft((current) => ({ ...current, bedrooms: null }))}
            >
              Any
            </PillButton>
            {BEDROOM_OPTIONS.map((count) => (
              <PillButton
                key={count}
                pressed={draft.bedrooms === count}
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    bedrooms: current.bedrooms === count ? null : count,
                  }))
                }
              >
                {count}+
              </PillButton>
            ))}
          </div>
        </fieldset>

        {/* Bathrooms */}
        <fieldset className="border-t border-border pt-5">
          <legend className="text-sm font-semibold text-foreground">Bathrooms</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            <PillButton
              pressed={draft.bathrooms === null}
              onClick={() => setDraft((current) => ({ ...current, bathrooms: null }))}
            >
              Any
            </PillButton>
            {BATHROOM_OPTIONS.map((count) => (
              <PillButton
                key={count}
                pressed={draft.bathrooms === count}
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    bathrooms: current.bathrooms === count ? null : count,
                  }))
                }
              >
                {count}+
              </PillButton>
            ))}
          </div>
        </fieldset>

        {/* Amenities */}
        <fieldset className="border-t border-border pt-5">
          <legend className="text-sm font-semibold text-foreground">Amenities</legend>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Stays must have every amenity you pick
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {facets.amenities.map((amenity) => {
              const selected = draft.amenities.includes(amenity.key);
              return (
                <button
                  key={amenity.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleAmenity(amenity.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1",
                    selected
                      ? "border-primary bg-primary-soft text-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <AmenityIcon icon={amenity.icon} className="size-3.5 shrink-0" />
                  {amenity.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>

      <div
        className={cn(
          isSheet
            ? "flex items-center gap-2 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            : "mt-6 flex items-center gap-2 border-t border-border pt-4",
        )}
      >
        <Button
          type="button"
          variant="ghost"
          onClick={handleClear}
          disabled={!hasActiveFilters && !dirty}
          className="h-10 shrink-0 gap-1.5 px-3"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          Clear
        </Button>
        <Button
          type="submit"
          disabled={!isSheet && !dirty}
          className="h-10 flex-1 rounded-xl text-sm font-semibold"
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function PillButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "min-w-12 rounded-lg border px-3 py-1.5 text-sm font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1",
        pressed
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
