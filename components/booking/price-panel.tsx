"use client";

import Link from "next/link";
import { CalendarCheck, Star, Users } from "lucide-react";
import {
  CANCELLATION_POLICIES,
  DEFAULT_SERVICE_FEE_PCT,
  DEFAULT_TAX_PCT,
  type CancellationPolicyKey,
} from "@/lib/constants";
import { formatDateRangeIST, formatINR, nightsBetween } from "@/lib/utils";
import { formatGuestsLabel } from "@/lib/guests";
import { useBooking } from "@/components/booking/booking-context";
import { usePriceQuote } from "@/components/booking/use-price-quote";
import { GuestStepper } from "@/components/search/guest-stepper";
import { Button } from "@/components/ui/button";

export type PricePanelListing = {
  id: string;
  slug: string;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  maxGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  cancellationPolicy: CancellationPolicyKey;
  rating: number | null;
  reviewCount: number;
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
 * Every dates/guest change asks the server for an authoritative quote via
 * POST /api/listings/:id/price (live availability + ₹ total with en-IN grouping).
 */
export function PricePanel({ listing }: { listing: PricePanelListing }) {
  const { selection, guests, maxGuests, setGuests, selectRange } = useBooking();
  const { checkIn, checkOut } = selection;
  const state = usePriceQuote({
    listingId: listing.id,
    checkIn,
    checkOut,
    adults: guests.adults,
    children: guests.children,
    infants: guests.infants,
  });

  const quote = state.quote;
  const isAvailable = Boolean(quote?.available && !state.error);
  const policy = CANCELLATION_POLICIES[listing.cancellationPolicy];
  const nightlySumPaise = quote ? quote.nightlyTotalPaise + quote.discountPaise : 0;
  const avgNightlyPaise =
    quote && quote.nights > 0 ? nightlySumPaise / quote.nights : 0;
  const uniformNightly = Number.isInteger(avgNightlyPaise);
  const payingGuests = guests.adults + guests.children;
  const extraGuests = Math.max(0, payingGuests - listing.includedGuests);

  const reserveParams = new URLSearchParams();
  if (checkIn) reserveParams.set("checkIn", checkIn);
  if (checkOut) reserveParams.set("checkOut", checkOut);
  reserveParams.set("adults", String(guests.adults));
  if (guests.children > 0) reserveParams.set("children", String(guests.children));
  if (guests.infants > 0) reserveParams.set("infants", String(guests.infants));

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
          <p className="mt-1 flex items-center gap-1.5 text-sm text-foreground">
            <CalendarCheck className="size-3.5 shrink-0 text-primary" aria-hidden />
            {checkIn && checkOut
              ? `${quote?.nights ?? nightsBetween(checkIn, checkOut)} ${
                  (quote?.nights ?? nightsBetween(checkIn, checkOut)) === 1
                    ? "night"
                    : "nights"
                } selected`
              : checkIn
                ? "Pick a check-out date"
                : "Select dates on the calendar"}
          </p>
        </div>

        <details className="group border-b border-border">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm text-foreground outline-none select-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset">
            <span className="flex min-w-0 items-center gap-1.5">
              <Users className="size-3.5 shrink-0 text-primary" aria-hidden />
              <span className="truncate">{formatGuestsLabel(guests)}</span>
            </span>
            <span className="shrink-0 text-xs font-medium text-primary group-open:hidden">
              Change
            </span>
            <span className="hidden shrink-0 text-xs font-medium text-primary group-open:inline">
              Done
            </span>
          </summary>
          <div className="px-4 pb-4">
            <GuestStepper value={guests} onChange={setGuests} maxGuests={maxGuests} />
            <p className="mt-3 text-xs text-muted-foreground">
              Up to {listing.maxGuests} {listing.maxGuests === 1 ? "guest" : "guests"}
              {guests.infants > 0 ? " · infants stay free" : ""}
            </p>
          </div>
        </details>

        {state.error ? (
          <div className="px-4 py-4" role="status">
            <p className="text-sm text-warning">{state.error}</p>
            {state.alternatives.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Nearest available dates
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {state.alternatives.map((alternative) => (
                    <button
                      key={`${alternative.checkIn}-${alternative.checkOut}`}
                      type="button"
                      onClick={() =>
                        selectRange(alternative.checkIn, alternative.checkOut)
                      }
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm transition-colors hover:border-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                    >
                      <span className="font-medium text-foreground">
                        {formatDateRangeIST(alternative.checkIn, alternative.checkOut)}{" "}
                        · {alternative.nights}{" "}
                        {alternative.nights === 1 ? "night" : "nights"}
                      </span>
                      <span className="shrink-0 text-foreground tabular-nums">
                        {formatINR(alternative.totalPaise)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : quote && checkIn && checkOut ? (
          <div
            className={`flex flex-col gap-2.5 px-4 py-4 transition-opacity duration-150 ${
              state.loading ? "opacity-60" : "opacity-100"
            }`}
            aria-live="polite"
            aria-busy={state.loading}
          >
            <Row
              label={
                uniformNightly
                  ? `${formatINR(avgNightlyPaise)} × ${quote.nights} ${quote.nights === 1 ? "night" : "nights"}`
                  : `Nightly rate × ${quote.nights} ${quote.nights === 1 ? "night" : "nights"}`
              }
              value={formatINR(nightlySumPaise)}
            />
            {quote.discountPaise > 0 && (
              <Row
                label="Long-stay discount"
                value={`−${formatINR(quote.discountPaise)}`}
              />
            )}
            {quote.extraGuestFeePaise > 0 && (
              <Row
                label={`Extra guest fee (${extraGuests} × ${formatINR(listing.extraGuestFeePaise)} × ${quote.nights})`}
                value={formatINR(quote.extraGuestFeePaise)}
              />
            )}
            {quote.cleaningFeePaise > 0 && (
              <Row label="Cleaning fee" value={formatINR(quote.cleaningFeePaise)} />
            )}
            <Row
              label={`Service fee (${DEFAULT_SERVICE_FEE_PCT}%)`}
              value={formatINR(quote.serviceFeePaise)}
            />
            {quote.taxPaise > 0 && (
              <Row
                label={`Tax (${DEFAULT_TAX_PCT}%)`}
                value={formatINR(quote.taxPaise)}
              />
            )}
            <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-3 text-base font-semibold">
              <span>Total</span>
              <span className="tabular-nums" data-testid="price-total">
                {quote.totalFormatted}
              </span>
            </div>
          </div>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground">
            {state.loading
              ? "Checking availability and price…"
              : "Total includes cleaning and service fees — no surprises at checkout."}
          </p>
        )}
      </div>

      <div className="mt-4">
        {isAvailable && checkIn && checkOut ? (
          <Button asChild className="h-11 w-full text-base">
            <Link href={`/book/${listing.id}?${reserveParams.toString()}`}>
              Reserve
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline" className="h-11 w-full text-base">
            <a href="#availability">Choose dates</a>
          </Button>
        )}
        <p className="mt-2 text-center text-xs text-muted-foreground">
          You won&apos;t be charged yet · 15-minute hold at checkout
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
