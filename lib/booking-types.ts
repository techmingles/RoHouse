/**
 * Shared booking types (client + server safe, no Node-only imports).
 * Shapes mirror dev/04-api-spec.md public endpoints.
 */

export type GuestCountsDto = {
  adults: number;
  children: number;
  infants: number;
};

export type NightlyPriceDto = {
  date: string;
  pricePaise: number;
};

export type QuoteErrorCode =
  | "DATE_UNAVAILABLE"
  | "MIN_NIGHTS"
  | "MAX_GUESTS"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "CONFLICT"
  | "PAYMENT_FAILED"
  | "INTERNAL";

export type AlternativeRange = {
  checkIn: string;
  checkOut: string;
  nights: number;
  totalPaise: number;
};

export type PriceQuote = {
  available: boolean;
  nights: number;
  nightlyBreakdown: NightlyPriceDto[];
  nightlyTotalPaise: number;
  discountPaise: number;
  extraGuestFeePaise: number;
  cleaningFeePaise: number;
  serviceFeePaise: number;
  taxPaise: number;
  /** Effective percentages used to compute the fee/tax lines. */
  serviceFeePct: number;
  taxPct: number;
  totalPaise: number;
  totalFormatted: string;
  currency: "INR";
  minNights: number;
};

export type QuoteApiError = {
  code: string;
  message: string;
  details?: {
    reason?: string;
    alternatives?: AlternativeRange[];
    [key: string]: unknown;
  };
};

/** 200 body of POST /api/listings/:id/price, or an unavailable response with `error`. */
export type PriceQuoteResponse = PriceQuote & {
  error?: QuoteApiError;
};

export type ApiErrorEnvelope = {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
};

export type CreateBookingResponse = {
  bookingReference: string;
  razorpayOrderId: string;
  razorpayKeyId: string;
  amountPaise: number;
  currency: "INR";
  prefill: { name: string; email: string; contact: string };
  expiresAt: string;
  /** True when running the built-in simulated checkout (placeholder Razorpay keys). */
  mock: boolean;
};

export type BookingStatusDto = "PENDING" | "CONFIRMED" | "CANCELLED" | "COMPLETED";

export type PaymentStatusDto =
  "UNPAID" | "PAID" | "REFUNDED" | "PARTIALLY_REFUNDED" | "FAILED";

export type BookingLookupResponse = {
  reference: string;
  status: BookingStatusDto;
  paymentStatus: PaymentStatusDto;
  createdAt: string;
  expiresAt: string | null;
  listing: {
    id: string;
    slug: string;
    title: string;
    city: string;
    neighborhood: string | null;
    area: string;
    cover: { url: string; alt: string } | null;
    /** Only present once the booking is CONFIRMED. */
    address: string | null;
    checkInTime: string;
    checkOutTime: string;
    cancellationPolicy: "FLEXIBLE" | "MODERATE" | "STRICT";
  };
  dates: { checkIn: string; checkOut: string; nights: number };
  guests: { adults: number; children: number; infants: number };
  price: {
    nightlyTotalPaise: number;
    discountPaise: number;
    extraGuestFeePaise: number;
    cleaningFeePaise: number;
    serviceFeePaise: number;
    taxPaise: number;
    totalPaise: number;
    totalFormatted: string;
    currency: "INR";
  };
  policy: { key: "FLEXIBLE" | "MODERATE" | "STRICT"; label: string; summary: string };
};

export type CancelBookingResponse = {
  status: "CANCELLED";
  refundEligible: boolean;
};
