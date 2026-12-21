/**
 * RoHouse pricing engine — pure, deterministic, integer paise only.
 *
 * This is the single source of truth used by the public price panel, the
 * booking API and the admin manual-booking flow. Never compute prices anywhere
 * else, and never trust a price sent by the client.
 *
 * Spec: dev/01-product-spec.md §5 (Pricing)
 */

export type NightlyPrice = {
  /** Calendar date of the night, YYYY-MM-DD */
  date: string;
  /** Price for this night in paise (>= 0 integer) */
  pricePaise: number;
};

export type PriceInput = {
  /** One entry per night of the stay (length = nights) */
  nightly: readonly NightlyPrice[];
  cleaningFeePaise: number;
  /** Per extra guest, per night */
  extraGuestFeePaise: number;
  /** Guests included in the nightly rate before the extra-guest fee applies */
  includedGuests: number;
  adults: number;
  children: number;
  /** Infants are never charged and never count toward extra guests */
  infants?: number;
  /** Platform service fee percent, e.g. 12 */
  serviceFeePct: number;
  /** Tax percent applied on (subtotal + cleaning + service), e.g. GST */
  taxPct: number;
  /** Discount percent for stays >= weeklyMinNights (default 7) */
  weeklyDiscountPct?: number;
  /** Discount percent for stays >= monthlyMinNights (default 28) */
  monthlyDiscountPct?: number;
  weeklyMinNights?: number;
  monthlyMinNights?: number;
};

export type PriceBreakdown = {
  nights: number;
  /** Sum of nightly prices minus discount (before extra-guest fee) */
  nightlyTotalPaise: number;
  discountPct: number;
  discountPaise: number;
  extraGuestFeePaise: number;
  cleaningFeePaise: number;
  /** Sum before fees: nightlyTotal + extraGuestFee */
  subtotalPaise: number;
  serviceFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  currency: "INR";
};

const DEFAULT_WEEKLY_MIN_NIGHTS = 7;
const DEFAULT_MONTHLY_MIN_NIGHTS = 28;

function assertNonNegativeInt(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(
      `${name} must be a non-negative integer (paise), got ${value}`,
    );
  }
}

function assertPercent(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${name} must be between 0 and 100, got ${value}`);
  }
}

/** Round half-up for non-negative minor-unit amounts. */
function pctOf(amountPaise: number, pct: number): number {
  if (pct === 0 || amountPaise === 0) return 0;
  return Math.round((amountPaise * pct) / 100);
}

/**
 * Calculate the full price breakdown for a stay.
 * Never mutates its input. All outputs are integers (paise).
 */
export function calculatePrice(input: PriceInput): PriceBreakdown {
  for (const [i, night] of input.nightly.entries()) {
    assertNonNegativeInt(night.pricePaise, `nightly[${i}].pricePaise`);
  }
  assertNonNegativeInt(input.cleaningFeePaise, "cleaningFeePaise");
  assertNonNegativeInt(input.extraGuestFeePaise, "extraGuestFeePaise");
  assertNonNegativeInt(input.adults, "adults");
  assertNonNegativeInt(input.children, "children");
  assertNonNegativeInt(input.includedGuests, "includedGuests");
  assertPercent(input.serviceFeePct, "serviceFeePct");
  assertPercent(input.taxPct, "taxPct");

  const weeklyPct = input.weeklyDiscountPct ?? 0;
  const monthlyPct = input.monthlyDiscountPct ?? 0;
  assertPercent(weeklyPct, "weeklyDiscountPct");
  assertPercent(monthlyPct, "monthlyDiscountPct");

  const weeklyMin = input.weeklyMinNights ?? DEFAULT_WEEKLY_MIN_NIGHTS;
  const monthlyMin = input.monthlyMinNights ?? DEFAULT_MONTHLY_MIN_NIGHTS;

  const nights = input.nightly.length;
  const nightlySum = input.nightly.reduce((sum, night) => sum + night.pricePaise, 0);

  // Discounts never stack — the larger applicable discount wins.
  let bestPct = 0;
  if (nights >= weeklyMin && weeklyPct > 0) bestPct = Math.max(bestPct, weeklyPct);
  if (nights >= monthlyMin && monthlyPct > 0) bestPct = Math.max(bestPct, monthlyPct);

  const discountPaise = pctOf(nightlySum, bestPct);
  const nightlyTotalPaise = nightlySum - discountPaise;

  const payingGuests = input.adults + input.children;
  const chargeableGuests = Math.max(0, payingGuests - input.includedGuests);
  const extraGuestFeePaise = chargeableGuests * input.extraGuestFeePaise * nights;

  const subtotalPaise = nightlyTotalPaise + extraGuestFeePaise;
  const cleaningFeePaise = input.cleaningFeePaise;
  const serviceFeePaise = pctOf(subtotalPaise, input.serviceFeePct);
  const taxPaise = pctOf(
    subtotalPaise + cleaningFeePaise + serviceFeePaise,
    input.taxPct,
  );
  const totalPaise =
    nightlyTotalPaise +
    extraGuestFeePaise +
    cleaningFeePaise +
    serviceFeePaise +
    taxPaise;

  return {
    nights,
    nightlyTotalPaise,
    discountPct: bestPct,
    discountPaise,
    extraGuestFeePaise,
    cleaningFeePaise,
    subtotalPaise,
    serviceFeePaise,
    taxPaise,
    totalPaise,
    currency: "INR",
  };
}

/**
 * Expand the nightly price list for a stay from a base price and optional
 * seasonal overrides. Overrides that overlap resolve "last one supplied wins
 * per night" (callers should order them by creation time ascending).
 *
 * Pure helper used by the price API and the assistant's quotePrice tool.
 */
export function buildNightlyPrices(params: {
  checkIn: string;
  checkOut: string;
  basePricePaise: number;
  overrides?: readonly {
    startDate: string | Date;
    endDate: string | Date;
    nightlyPricePaise: number;
  }[];
}): NightlyPrice[] {
  const { checkIn, checkOut, basePricePaise, overrides = [] } = params;
  const toIso = (v: string | Date): string =>
    typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10);
  const normOverrides = overrides.map((o) => ({
    start: toIso(o.startDate),
    end: toIso(o.endDate),
    pricePaise: o.nightlyPricePaise,
  }));

  const nights: NightlyPrice[] = [];
  const cursor = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) return nights;

  while (cursor < end) {
    const date = cursor.toISOString().slice(0, 10);
    let pricePaise = basePricePaise;
    for (const o of normOverrides) {
      if (date >= o.start && date < o.end) pricePaise = o.pricePaise;
    }
    nights.push({ date, pricePaise });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return nights;
}
