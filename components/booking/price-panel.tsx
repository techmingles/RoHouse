"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Star } from "lucide-react";
import {
  CANCELLATION_POLICIES,
  DEFAULT_SERVICE_FEE_PCT,
  DEFAULT_TAX_PCT,
  type CancellationPolicyKey,
} from "@/lib/constants";
import { buildNightlyPrices, calculatePrice } from "@/lib/pricing";
import { formatINR, nightsBetween } from "@/lib/utils";
import { useBooking } from "@/components/booking/booking-context";
import { Button } from "@/components/ui/button";

export type PricePanelListing = {
  id: string;
  slug: string;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  cancellationPolicy: CancellationPolicyKey;
  rating: number | null;
  reviewCount: number;
  overrides: Array<{
    startDate: string;
    endDate: string;
    nightlyPricePaise: number;
  }>;
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="shrink-0 text-foreground tabular-nums">{value}</span>
    </div>
  );
}

/**
 * Sticky price panel for the listing detail page.
 * Phase 2: computes static totals for the selected range with the shared
 * pricing engine. Phase 4 swaps this for the live server quote endpoint.
 */
export function PricePanel({ listing }: { listing: PricePanelListing }) {
  const { selection, adults } = useBooking();
  const { checkIn, checkOut } = selection;

  const quote = useMemo(() => {
    if (!checkIn || !checkOut) return null;
    const nights = nightsBetween(checkIn, checkOut);
    if (!Number.isFinite(nights) || nights <= 0) {
      return {
        error: "Check-out must be after check-in." as string,
        nights,
        breakdown: null,
      };
    }
    if (nights < listing.minNights) {
      return {
        error: `Minimum stay is ${listing.minNights} ${listing.minNights === 1 ? "night" : "nights"}.`,
        nights,
        breakdown: null,
      };
    }
    if (nights > listing.maxNights) {
      return {
        error: `Maximum stay is ${listing.maxNights} nights.`,
        nights,
        breakdown: null,
      };
    }
    const nightly = buildNightlyPrices({
      checkIn,
      checkOut,
      basePricePaise: listing.basePricePaise,
      overrides: listing.overrides,
    });
    const breakdown = calculatePrice({
      nightly,
      cleaningFeePaise: listing.cleaningFeePaise,
      extraGuestFeePaise: listing.extraGuestFeePaise,
      includedGuests: listing.includedGuests,
      adults,
      children: 0,
      serviceFeePct: DEFAULT_SERVICE_FEE_PCT,
      taxPct: DEFAULT_TAX_PCT,
      weeklyDiscountPct: listing.weeklyDiscountPct,
      monthlyDiscountPct: listing.monthlyDiscountPct,
    });
    return { error: null, nights, breakdown };
  }, [checkIn, checkOut, listing, adults]);

  const breakdown = quote?.breakdown ?? null;
  const policy = CANCELLATION_POLICIES[listing.cancellationPolicy];
  const nightlySumPaise = breakdown
    ? breakdown.nightlyTotalPaise + breakdown.discountPaise
    : 0;
  const avgNightlyPaise =
    breakdown && breakdown.nights > 0 ? nightlySumPaise / breakdown.nights : 0;
  const uniformNightly = Number.isInteger(avgNightlyPaise);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] md:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xl font-semibold text-foreground">
          <span className="tabular-nums">{formatINR(listing.basePricePaise)}</span>{" "}
          <span className="text-sm font-normal text-muted-foreground">/ night</span>
        </p>
        {listing.rating !== null && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-foreground">
            <Star className="size-3.5 fill-primary text-primary" aria-hidden />
            {listing.rating.toFixed(1)}
            <span className="font-normal text-muted-foreground">
              ({listing.reviewCount})
            </span>
          </span>
        )}
      </div>

      <div className="mt-4 rounded-xl border border-border">
        <div className="border-b border-border px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Your stay
          </p>
          <p className="mt-1 text-sm text-foreground">
            {checkIn && checkOut
              ? `${quote?.nights} ${quote?.nights === 1 ? "night" : "nights"} selected`
              : checkIn
                ? "Pick a check-out date"
                : "Select dates on the calendar"}
          </p>
        </div>

        {quote?.error ? (
          <p className="px-4 py-4 text-sm text-warning" role="status">
            {quote.error}
          </p>
        ) : breakdown && checkIn && checkOut ? (
          <div className="flex flex-col gap-2.5 px-4 py-4" aria-live="polite">
            <Row
              label={
                uniformNightly
                  ? `${formatINR(avgNightlyPaise)} × ${breakdown.nights} ${breakdown.nights === 1 ? "night" : "nights"}`
                  : `Nightly rate × ${breakdown.nights} ${breakdown.nights === 1 ? "night" : "nights"}`
              }
              value={formatINR(nightlySumPaise)}
            />
            {breakdown.discountPaise > 0 && (
              <Row
                label={`${breakdown.discountPct}% long-stay discount`}
                value={`−${formatINR(breakdown.discountPaise)}`}
              />
            )}
            {breakdown.extraGuestFeePaise > 0 && (
              <Row
                label={`Extra guest fee (${Math.max(0, adults - listing.includedGuests)} × ${formatINR(listing.extraGuestFeePaise)} × ${breakdown.nights})`}
                value={formatINR(breakdown.extraGuestFeePaise)}
              />
            )}
            {breakdown.cleaningFeePaise > 0 && (
              <Row label="Cleaning fee" value={formatINR(breakdown.cleaningFeePaise)} />
            )}
            <Row
              label={`Service fee (${DEFAULT_SERVICE_FEE_PCT}%)`}
              value={formatINR(breakdown.serviceFeePaise)}
            />
            {breakdown.taxPaise > 0 && (
              <Row
                label={`Tax (${DEFAULT_TAX_PCT}%)`}
                value={formatINR(breakdown.taxPaise)}
              />
            )}
            <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-3 text-base font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(breakdown.totalPaise)}</span>
            </div>
          </div>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground">
            Total includes cleaning and service fees — no surprises at checkout.
          </p>
        )}
      </div>

      <div className="mt-4">
        {breakdown && checkIn && checkOut ? (
          <Button asChild className="h-11 w-full text-base">
            <Link
              href={`/book/${listing.id}?checkIn=${checkIn}&checkOut=${checkOut}&adults=${adults}`}
            >
              Reserve
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline" className="h-11 w-full text-base">
            <a href="#availability">Choose dates</a>
          </Button>
        )}
        <p className="mt-2 text-center text-xs text-muted-foreground">
          You won&apos;t be charged yet
        </p>
      </div>

      <div className="mt-4 border-t border-border pt-4">
        <p className="text-sm font-medium text-foreground">
          {policy.label} cancellation policy
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {policy.summary}
        </p>
      </div>
    </div>
  );
}
