import {
  addDaysIso,
  isAvailable,
  toIsoDate,
  type AvailabilityBlock,
  type AvailabilityBooking,
  type AvailabilityReason,
} from "@/lib/availability";
import { DEFAULT_SERVICE_FEE_PCT, DEFAULT_TAX_PCT } from "@/lib/constants";
import { buildNightlyPrices, calculatePrice } from "@/lib/pricing";
import { formatINR, nightsBetween } from "@/lib/utils";
import type { AlternativeRange, PriceQuote, QuoteErrorCode } from "@/lib/booking-types";

/**
 * Pure quote + alternative-range logic shared by POST /api/listings/:id/price,
 * POST /api/bookings and the admin manual-booking flow (Phase 6).
 * One pricing engine (lib/pricing.ts) and one availability engine
 * (lib/availability.ts) — nothing here touches the database.
 */

export type QuoteListing = {
  id: string;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  maxGuests: number;
};

export type QuoteOverride = {
  startDate: string | Date;
  endDate: string | Date;
  nightlyPricePaise: number;
};

export type QuoteInput = {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  infants: number;
};

/** Workspace-configured fee/tax percentages (defaults to the app constants). */
export type QuoteFees = {
  serviceFeePct?: number;
  taxPct?: number;
};

export type StayQuoteOk = {
  ok: true;
  quote: PriceQuote;
};

export type StayQuoteError = {
  ok: false;
  /** Null only when the date range itself is invalid (no nights to price). */
  quote: PriceQuote | null;
  reason: AvailabilityReason;
  code: QuoteErrorCode;
  status: 409 | 422;
  message: string;
  alternatives: AlternativeRange[];
};

export type StayQuoteResult = StayQuoteOk | StayQuoteError;

export function buildQuote(params: {
  listing: QuoteListing;
  overrides: readonly QuoteOverride[];
  input: QuoteInput;
  fees?: QuoteFees;
}): PriceQuote {
  const { listing, overrides, input, fees } = params;
  const nightly = buildNightlyPrices({
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    basePricePaise: listing.basePricePaise,
    overrides: overrides.map((override) => ({
      startDate: toIsoDate(override.startDate),
      endDate: toIsoDate(override.endDate),
      nightlyPricePaise: override.nightlyPricePaise,
    })),
  });
  const serviceFeePct = fees?.serviceFeePct ?? DEFAULT_SERVICE_FEE_PCT;
  const taxPct = fees?.taxPct ?? DEFAULT_TAX_PCT;
  const breakdown = calculatePrice({
    nightly,
    cleaningFeePaise: listing.cleaningFeePaise,
    extraGuestFeePaise: listing.extraGuestFeePaise,
    includedGuests: listing.includedGuests,
    adults: input.adults,
    children: input.children,
    infants: input.infants,
    serviceFeePct,
    taxPct,
    weeklyDiscountPct: listing.weeklyDiscountPct,
    monthlyDiscountPct: listing.monthlyDiscountPct,
  });

  return {
    available: true,
    nights: breakdown.nights,
    nightlyBreakdown: nightly,
    nightlyTotalPaise: breakdown.nightlyTotalPaise,
    discountPaise: breakdown.discountPaise,
    extraGuestFeePaise: breakdown.extraGuestFeePaise,
    cleaningFeePaise: breakdown.cleaningFeePaise,
    serviceFeePaise: breakdown.serviceFeePaise,
    taxPaise: breakdown.taxPaise,
    serviceFeePct,
    taxPct,
    totalPaise: breakdown.totalPaise,
    totalFormatted: formatINR(breakdown.totalPaise),
    currency: "INR",
    minNights: listing.minNights,
  };
}

const UNAVAILABLE_MESSAGE: Record<string, string> = {
  BOOKED: "Those dates aren't available. Try different dates.",
  BLOCKED: "Those dates aren't available. Try different dates.",
  TOO_SOON: "Those dates are too soon to book. Please pick a later check-in.",
  MAX_NIGHTS: "That stay is longer than this listing allows.",
  INVALID_RANGE: "Check-out must be after check-in.",
};

/**
 * Find up to `limit` alternative ranges near the requested check-in that are
 * available for the same stay length (at least the listing's minNights),
 * alternating outward from the requested start and preferring later dates on
 * ties. Used for the 409 conflict UX ("nearest available ranges").
 */
export function findAlternativeRanges(params: {
  listing: QuoteListing;
  overrides: readonly QuoteOverride[];
  bookings: readonly AvailabilityBooking[];
  blocks: readonly AvailabilityBlock[];
  requested: {
    checkIn: string;
    checkOut: string;
    adults: number;
    children: number;
    infants: number;
  };
  now?: Date;
  limit?: number;
  searchDays?: number;
  fees?: QuoteFees;
}): AlternativeRange[] {
  const {
    listing,
    overrides,
    bookings,
    blocks,
    requested,
    now = new Date(),
    limit = 3,
    searchDays = 90,
    fees,
  } = params;

  const requestedNights = nightsBetween(requested.checkIn, requested.checkOut);
  if (!Number.isFinite(requestedNights) || requestedNights <= 0) return [];
  const duration = Math.min(
    listing.maxNights,
    Math.max(listing.minNights, requestedNights),
  );
  const guests = requested.adults + requested.children;

  const alternatives: AlternativeRange[] = [];
  const tryStart = (start: string) => {
    if (alternatives.length >= limit) return;
    const end = addDaysIso(start, duration);
    if (!end) return;
    const range = { checkIn: start, checkOut: end };
    const result = isAvailable(listing, bookings, blocks, range, { now, guests });
    if (!result.ok) return;
    const quote = buildQuote({
      listing,
      overrides,
      input: {
        checkIn: start,
        checkOut: end,
        adults: requested.adults,
        children: requested.children,
        infants: requested.infants,
      },
      fees,
    });
    alternatives.push({
      checkIn: start,
      checkOut: end,
      nights: quote.nights,
      totalPaise: quote.totalPaise,
    });
  };

  for (
    let offset = 1;
    offset <= searchDays && alternatives.length < limit;
    offset += 1
  ) {
    const later = addDaysIso(requested.checkIn, offset);
    if (later) tryStart(later);
    if (alternatives.length >= limit) break;
    const earlier = addDaysIso(requested.checkIn, -offset);
    if (earlier) tryStart(earlier);
  }

  return alternatives;
}

function errorMeta(reason: AvailabilityReason): {
  code: QuoteErrorCode;
  status: 409 | 422;
  message: string;
} {
  switch (reason) {
    case "MIN_NIGHTS":
      return { code: "MIN_NIGHTS", status: 422, message: "Minimum stay is too short." };
    case "MAX_GUESTS":
      return {
        code: "MAX_GUESTS",
        status: 422,
        message: "Too many guests for this stay.",
      };
    default:
      return {
        code: "DATE_UNAVAILABLE",
        status: 409,
        message: UNAVAILABLE_MESSAGE[reason] ?? "Those dates aren't available.",
      };
  }
}

/**
 * Server-authoritative stay quote: validates availability (range, advance
 * notice, stay length, guests, holds, blocks) and computes the total with the
 * shared pricing engine. Unavailable results still include the quote shape
 * (when the range has at least one night) so the UI can show what was priced.
 */
export function computeStayQuote(params: {
  listing: QuoteListing;
  overrides: readonly QuoteOverride[];
  bookings: readonly AvailabilityBooking[];
  blocks: readonly AvailabilityBlock[];
  input: QuoteInput;
  now?: Date;
  fees?: QuoteFees;
}): StayQuoteResult {
  const {
    listing,
    overrides,
    bookings,
    blocks,
    input,
    now = new Date(),
    fees,
  } = params;
  const nights = nightsBetween(input.checkIn, input.checkOut);
  if (!Number.isFinite(nights) || nights <= 0) {
    return {
      ok: false,
      quote: null,
      reason: "INVALID_RANGE",
      code: "DATE_UNAVAILABLE",
      status: 409,
      message: UNAVAILABLE_MESSAGE.INVALID_RANGE ?? "Check-out must be after check-in.",
      alternatives: [],
    };
  }

  const availability = isAvailable(listing, bookings, blocks, input, {
    now,
    guests: input.adults + input.children,
  });
  const baseQuote = buildQuote({ listing, overrides, input, fees });

  if (availability.ok) {
    return { ok: true, quote: baseQuote };
  }

  const meta = errorMeta(availability.reason);
  let message = meta.message;
  if (availability.reason === "MIN_NIGHTS") {
    const min = listing.minNights;
    message = `Minimum stay is ${min} ${min === 1 ? "night" : "nights"}.`;
  } else if (availability.reason === "MAX_GUESTS") {
    message = `This stay allows up to ${listing.maxGuests} ${listing.maxGuests === 1 ? "guest" : "guests"}.`;
  } else if (availability.reason === "MAX_NIGHTS") {
    message = `Maximum stay is ${listing.maxNights} nights.`;
  }

  const alternatives =
    availability.reason === "BOOKED" || availability.reason === "BLOCKED"
      ? findAlternativeRanges({
          listing,
          overrides,
          bookings,
          blocks,
          requested: input,
          now,
          fees,
        })
      : [];

  return {
    ok: false,
    quote: { ...baseQuote, available: false },
    reason: availability.reason,
    code: meta.code,
    status: meta.status,
    message,
    alternatives,
  };
}
