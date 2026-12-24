import { randomInt } from "node:crypto";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  addDaysIso,
  toIsoDate,
  type AvailabilityBlock,
  type AvailabilityBooking,
} from "@/lib/availability";
import {
  computeStayQuote,
  type QuoteInput,
  type QuoteListing,
  type QuoteOverride,
  type StayQuoteError,
  type StayQuoteOk,
} from "@/lib/booking-quote";
import { evaluateCancellation, policyDetails } from "@/lib/booking-policy";
import { PENDING_HOLD_MINUTES, type CancellationPolicyKey } from "@/lib/constants";
import { buildBookingIcs } from "@/lib/ics";
import { getPaymentProvider, type PaymentOrderInput } from "@/lib/payments";
import { getWorkspaceFees } from "@/lib/admin/settings";
import {
  sendBookingCancelledEmail,
  sendBookingConfirmedEmail,
  sendBookingReceivedEmail,
} from "@/lib/email";
import { absoluteUrl } from "@/lib/site";
import { formatDateRangeIST, formatINR } from "@/lib/utils";
import { formatGuestsLabel } from "@/lib/guests";
import type {
  BookingLookupResponse,
  BookingStatusDto,
  CancelBookingResponse,
  PaymentStatusDto,
  PriceQuote,
} from "@/lib/booking-types";
import {
  normalizeReference,
  type CreateBookingInput,
  type VerifyPaymentInput,
} from "@/lib/validation/bookings";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALTERNATIVE_SEARCH_DAYS = 90;
const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const MAX_BOOKING_ATTEMPTS = 4;
const EXPIRED_REASON = "Payment window expired";

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function listingLookup(ref: string): { id: string } | { slug: string } {
  return UUID_RE.test(ref) ? { id: ref } : { slug: ref };
}

/** Human-friendly booking reference: RH-XXXXXX (unambiguous alphabet). */
export function generateBookingReference(): string {
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += REFERENCE_ALPHABET[randomInt(0, REFERENCE_ALPHABET.length)];
  }
  return `RH-${code}`;
}

function readProperty(value: unknown, key: string): unknown {
  if (value && typeof value === "object" && key in value) {
    return (value as Record<string, unknown>)[key];
  }
  return undefined;
}

/** Extract a Postgres/Prisma error code from Prisma 7 driver-adapter errors. */
function readErrorCode(error: unknown): string | undefined {
  const direct = readProperty(error, "code");
  if (typeof direct === "string") return direct;
  const cause = readProperty(error, "cause");
  const causeCode = readProperty(cause, "code");
  if (typeof causeCode === "string") return causeCode;
  const original = readProperty(readProperty(cause, "originalCode"), "toString");
  void original;
  const meta = readProperty(error, "meta");
  const driver = readProperty(meta, "driverAdapterError");
  const driverCause = readProperty(driver, "cause");
  for (const candidate of [
    readProperty(driverCause, "originalCode"),
    readProperty(driverCause, "code"),
    readProperty(driverCause, "driverAdapterError"),
  ]) {
    if (typeof candidate === "string") return candidate;
    if (typeof candidate === "number") return String(candidate);
  }
  return undefined;
}

export function isRetryableConflict(error: unknown): boolean {
  const code = readErrorCode(error);
  return code === "P2034" || code === "40001" || code === "40P01";
}

export function isUniqueViolation(error: unknown): boolean {
  const code = readErrorCode(error);
  return code === "P2002" || code === "23505";
}

export function isExclusionViolation(error: unknown): boolean {
  const code = readErrorCode(error);
  return code === "23P01";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─────────────────────────────────────────────────────────────────────────────
// Selections & mappers
// ─────────────────────────────────────────────────────────────────────────────

const listingSelect = {
  id: true,
  slug: true,
  title: true,
  city: true,
  neighborhood: true,
  region: true,
  addressLine: true,
  postalCode: true,
  basePricePaise: true,
  cleaningFeePaise: true,
  extraGuestFeePaise: true,
  includedGuests: true,
  weeklyDiscountPct: true,
  monthlyDiscountPct: true,
  minNights: true,
  maxNights: true,
  advanceNoticeDays: true,
  maxGuests: true,
  cancellationPolicy: true,
  checkInTime: true,
  checkOutTime: true,
  currency: true,
} as const;

type ListingRow = Prisma.ListingGetPayload<{ select: typeof listingSelect }>;

function toQuoteListing(listing: ListingRow): QuoteListing {
  return {
    id: listing.id,
    basePricePaise: listing.basePricePaise,
    cleaningFeePaise: listing.cleaningFeePaise,
    extraGuestFeePaise: listing.extraGuestFeePaise,
    includedGuests: listing.includedGuests,
    weeklyDiscountPct: listing.weeklyDiscountPct,
    monthlyDiscountPct: listing.monthlyDiscountPct,
    minNights: listing.minNights,
    maxNights: listing.maxNights,
    advanceNoticeDays: listing.advanceNoticeDays,
    maxGuests: listing.maxGuests,
  };
}

function availabilityWindow(input: { checkIn: string; checkOut: string }): {
  windowStart: Date;
  windowEnd: Date;
} {
  const startIso =
    addDaysIso(input.checkIn, -(ALTERNATIVE_SEARCH_DAYS + 2)) || input.checkIn;
  const endIso =
    addDaysIso(input.checkIn, ALTERNATIVE_SEARCH_DAYS + 367) || input.checkOut;
  return { windowStart: utcDate(startIso), windowEnd: utcDate(endIso) };
}

type RawBookingHold = {
  checkIn: Date;
  checkOut: Date;
  status: string;
  expiresAt: Date | null;
};

type RawBlock = { startDate: Date; endDate: Date };
type RawOverride = {
  startDate: Date;
  endDate: Date;
  nightlyPricePaise: number;
};

function toAvailabilityBookings(rows: RawBookingHold[]): AvailabilityBooking[] {
  return rows.map((row) => ({
    checkIn: toIsoDate(row.checkIn),
    checkOut: toIsoDate(row.checkOut),
    status: row.status,
    expiresAt: row.expiresAt,
  }));
}

function toAvailabilityBlocks(rows: RawBlock[]): AvailabilityBlock[] {
  return rows.map((row) => ({
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
  }));
}

function toQuoteOverrides(rows: RawOverride[]): QuoteOverride[] {
  return rows.map((row) => ({
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
    nightlyPricePaise: row.nightlyPricePaise,
  }));
}

function listingArea(listing: { neighborhood: string | null; city: string }): string {
  return [listing.neighborhood, listing.city].filter(Boolean).join(", ");
}

function listingFullAddress(listing: {
  addressLine: string | null;
  neighborhood: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
}): string | null {
  const parts = [
    listing.addressLine,
    listing.neighborhood,
    listing.city,
    listing.region,
    listing.postalCode,
  ].filter((part): part is string => Boolean(part && part.trim()));
  return parts.length > 0 ? parts.join(", ") : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// PENDING hold expiry (on-read cleanup + cron)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Release expired PENDING holds so their dates become bookable again.
 * Expiry is lazy (called on availability/quote/booking/lookup reads) and via
 * GET /api/cron/expire-holds. PENDING bookings marked PAID are never expired.
 */
export async function expireStaleHolds(
  now: Date = new Date(),
  options: { listingId?: string; reference?: string } = {},
): Promise<number> {
  const result = await prisma.booking.updateMany({
    where: {
      status: "PENDING",
      paymentStatus: { not: "PAID" },
      expiresAt: { lt: now },
      ...(options.listingId ? { listingId: options.listingId } : {}),
      ...(options.reference ? { reference: options.reference } : {}),
    },
    data: {
      status: "CANCELLED",
      cancelledAt: now,
      cancellationReason: EXPIRED_REASON,
    },
  });
  return result.count;
}

// ─────────────────────────────────────────────────────────────────────────────
// Quotes: POST /api/listings/:id/price
// ─────────────────────────────────────────────────────────────────────────────

export type QuoteServiceResult =
  | { ok: true; quote: PriceQuote }
  | { ok: false; notFound: true }
  | {
      ok: false;
      notFound?: false;
      quote: PriceQuote | null;
      code: StayQuoteError["code"];
      status: 409 | 422;
      message: string;
      details: { reason: string; alternatives?: StayQuoteError["alternatives"] };
    };

export async function quoteListingStay(params: {
  listingRef: string;
  input: QuoteInput;
  now?: Date;
}): Promise<QuoteServiceResult> {
  const now = params.now ?? new Date();
  const listing = await prisma.listing.findFirst({
    where: { status: "PUBLISHED", ...listingLookup(params.listingRef) },
    select: listingSelect,
  });
  if (!listing) return { ok: false, notFound: true };

  await expireStaleHolds(now, { listingId: listing.id });

  const { windowStart, windowEnd } = availabilityWindow(params.input);
  const [fees, bookings, blocks, overrides] = await Promise.all([
    getWorkspaceFees(),
    prisma.booking.findMany({
      where: {
        listingId: listing.id,
        status: { in: ["PENDING", "CONFIRMED"] },
        checkIn: { lt: windowEnd },
        checkOut: { gt: windowStart },
      },
      select: { checkIn: true, checkOut: true, status: true, expiresAt: true },
    }),
    prisma.listingBlock.findMany({
      where: {
        listingId: listing.id,
        startDate: { lt: windowEnd },
        endDate: { gt: windowStart },
      },
      select: { startDate: true, endDate: true },
    }),
    prisma.priceOverride.findMany({
      where: {
        listingId: listing.id,
        startDate: { lt: windowEnd },
        endDate: { gt: windowStart },
      },
      orderBy: { createdAt: "asc" },
      select: { startDate: true, endDate: true, nightlyPricePaise: true },
    }),
  ]);

  const result = computeStayQuote({
    listing: toQuoteListing(listing),
    overrides: toQuoteOverrides(overrides),
    bookings: toAvailabilityBookings(bookings),
    blocks: toAvailabilityBlocks(blocks),
    input: params.input,
    now,
    fees,
  });

  return mapStayQuoteResult(result);
}

function mapStayQuoteResult(
  result: StayQuoteResult,
): Exclude<QuoteServiceResult, { notFound: true }> {
  if (result.ok) return { ok: true, quote: result.quote };
  return {
    ok: false,
    quote: result.quote,
    code: result.code,
    status: result.status,
    message: result.message,
    details: {
      reason: result.reason,
      ...(result.alternatives.length > 0 ? { alternatives: result.alternatives } : {}),
    },
  };
}

type StayQuoteResult = StayQuoteOk | StayQuoteError;

// ─────────────────────────────────────────────────────────────────────────────
// Create booking: POST /api/bookings
// ─────────────────────────────────────────────────────────────────────────────

export type CreateBookingResult =
  | {
      ok: true;
      booking: {
        id: string;
        reference: string;
        expiresAt: Date;
        totalPaise: number;
        nights: number;
      };
      orderId: string;
      mock: boolean;
      keyId: string;
    }
  | { ok: false; kind: "NOT_FOUND"; message: string }
  | {
      ok: false;
      kind: "UNAVAILABLE";
      code: "DATE_UNAVAILABLE" | "MIN_NIGHTS" | "MAX_GUESTS";
      message: string;
      details: { reason: string; alternatives?: StayQuoteError["alternatives"] };
    }
  | { ok: false; kind: "CONFLICT"; message: string }
  | { ok: false; kind: "PAYMENT_FAILED"; message: string };

export async function createBooking(
  input: CreateBookingInput,
  options: { now?: Date } = {},
): Promise<CreateBookingResult> {
  const now = options.now ?? new Date();
  const provider = getPaymentProvider();

  const initialListing = await prisma.listing.findFirst({
    where: { status: "PUBLISHED", ...listingLookup(input.listingId) },
    select: { id: true },
  });
  if (!initialListing) {
    return { ok: false, kind: "NOT_FOUND", message: "We couldn't find that stay." };
  }
  const listingId = initialListing.id;
  const fees = await getWorkspaceFees();

  let created: {
    bookingId: string;
    reference: string;
    expiresAt: Date;
    totalPaise: number;
    nights: number;
    listingTitle: string;
    listing: ListingRow;
  } | null = null;

  for (let attempt = 0; attempt < MAX_BOOKING_ATTEMPTS && !created; attempt += 1) {
    const reference = generateBookingReference();
    try {
      const outcome = await prisma.$transaction(
        async (tx) => {
          // Serialize concurrent booking attempts for the same listing.
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM listings WHERE id = ${listingId}::uuid FOR UPDATE
          `;
          if (locked.length === 0) {
            return { kind: "NOT_FOUND" as const };
          }
          const listing = await tx.listing.findFirst({
            where: { id: listingId, status: "PUBLISHED" },
            select: listingSelect,
          });
          if (!listing) return { kind: "NOT_FOUND" as const };

          // Release expired holds for this listing before checking overlap.
          await tx.booking.updateMany({
            where: {
              listingId,
              status: "PENDING",
              paymentStatus: { not: "PAID" },
              expiresAt: { lt: now },
            },
            data: {
              status: "CANCELLED",
              cancelledAt: now,
              cancellationReason: EXPIRED_REASON,
            },
          });

          const { windowStart, windowEnd } = availabilityWindow(input);
          const [bookings, blocks, overrides] = await Promise.all([
            tx.booking.findMany({
              where: {
                listingId,
                status: { in: ["PENDING", "CONFIRMED"] },
                checkIn: { lt: windowEnd },
                checkOut: { gt: windowStart },
              },
              select: {
                checkIn: true,
                checkOut: true,
                status: true,
                expiresAt: true,
              },
            }),
            tx.listingBlock.findMany({
              where: {
                listingId,
                startDate: { lt: windowEnd },
                endDate: { gt: windowStart },
              },
              select: { startDate: true, endDate: true },
            }),
            tx.priceOverride.findMany({
              where: {
                listingId,
                startDate: { lt: windowEnd },
                endDate: { gt: windowStart },
              },
              orderBy: { createdAt: "asc" },
              select: { startDate: true, endDate: true, nightlyPricePaise: true },
            }),
          ]);

          // Server-authoritative re-check + recompute (client price is ignored).
          const stay = computeStayQuote({
            listing: toQuoteListing(listing),
            overrides: toQuoteOverrides(overrides),
            bookings: toAvailabilityBookings(bookings),
            blocks: toAvailabilityBlocks(blocks),
            input: {
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              adults: input.adults,
              children: input.children,
              infants: input.infants,
            },
            now,
            fees,
          });

          if (!stay.ok) {
            return {
              kind: "UNAVAILABLE" as const,
              code: stay.code as "DATE_UNAVAILABLE" | "MIN_NIGHTS" | "MAX_GUESTS",
              message: stay.message,
              details: {
                reason: stay.reason,
                ...(stay.alternatives.length > 0
                  ? { alternatives: stay.alternatives }
                  : {}),
              },
            };
          }

          const quote = stay.quote;
          const expiresAt = new Date(now.getTime() + PENDING_HOLD_MINUTES * 60_000);
          const existingGuest = await tx.user.findUnique({
            where: { email: input.guest.email },
            select: { id: true },
          });

          const booking = await tx.booking.create({
            data: {
              reference,
              listingId,
              guestId: existingGuest?.id ?? null,
              guestName: input.guest.name,
              guestEmail: input.guest.email.toLowerCase(),
              guestPhone: input.guest.phone,
              checkIn: utcDate(input.checkIn),
              checkOut: utcDate(input.checkOut),
              nights: quote.nights,
              adults: input.adults,
              children: input.children,
              infants: input.infants,
              nightlyTotalPaise: quote.nightlyTotalPaise,
              cleaningFeePaise: quote.cleaningFeePaise,
              extraGuestFeePaise: quote.extraGuestFeePaise,
              serviceFeePaise: quote.serviceFeePaise,
              taxPaise: quote.taxPaise,
              totalPaise: quote.totalPaise,
              currency: "INR",
              status: "PENDING",
              paymentStatus: "UNPAID",
              paymentProvider: "RAZORPAY",
              notes: input.notes ?? null,
              source: "WEB",
              expiresAt,
              createdAt: now,
            },
            select: {
              id: true,
              reference: true,
              expiresAt: true,
              totalPaise: true,
              nights: true,
            },
          });

          return {
            kind: "CREATED" as const,
            bookingId: booking.id,
            reference: booking.reference,
            expiresAt: expiresAt,
            totalPaise: quote.totalPaise,
            nights: booking.nights,
            listingTitle: listing.title,
            listing,
          };
        },
        { isolationLevel: "Serializable", timeout: 15_000, maxWait: 10_000 },
      );

      if (outcome.kind === "CREATED") {
        created = {
          bookingId: outcome.bookingId,
          reference: outcome.reference,
          expiresAt: outcome.expiresAt,
          totalPaise: outcome.totalPaise,
          nights: outcome.nights,
          listingTitle: outcome.listingTitle,
          listing: outcome.listing,
        };
        break;
      }
      if (outcome.kind === "NOT_FOUND") {
        return { ok: false, kind: "NOT_FOUND", message: "We couldn't find that stay." };
      }
      return {
        ok: false,
        kind: "UNAVAILABLE",
        code: outcome.code,
        message: outcome.message,
        details: outcome.details,
      };
    } catch (error) {
      if (isRetryableConflict(error) || isUniqueViolation(error)) {
        await sleep(15 + randomInt(0, 30));
        continue;
      }
      if (isExclusionViolation(error)) {
        // Another transaction committed an overlapping booking first. Re-read
        // fresh so the caller gets the same 409 + alternative dates UX as a
        // regular DATE_UNAVAILABLE response.
        try {
          const fresh = await quoteListingStay({
            listingRef: listingId,
            input: {
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              adults: input.adults,
              children: input.children,
              infants: input.infants,
            },
            now,
          });
          if (!fresh.ok && !fresh.notFound) {
            return {
              ok: false,
              kind: "UNAVAILABLE",
              code:
                fresh.code === "MIN_NIGHTS" || fresh.code === "MAX_GUESTS"
                  ? fresh.code
                  : "DATE_UNAVAILABLE",
              message: fresh.message,
              details: fresh.details,
            };
          }
        } catch {
          // Fall through to the generic conflict message below.
        }
        return {
          ok: false,
          kind: "CONFLICT",
          message:
            "Those dates were just booked by another guest. Please pick different dates.",
        };
      }
      throw error;
    }
  }

  if (!created) {
    return {
      ok: false,
      kind: "CONFLICT",
      message: "We couldn't reserve those dates just now. Please try again.",
    };
  }

  const orderInput: PaymentOrderInput = {
    bookingId: created.bookingId,
    amountPaise: created.totalPaise,
    currency: "INR",
    receipt: created.reference,
    notes: { bookingReference: created.reference },
  };

  let orderId: string;
  try {
    const order = await provider.createOrder(orderInput);
    orderId = order.orderId;
    const updated = await prisma.booking.updateMany({
      where: { id: created.bookingId, status: "PENDING" },
      data: { paymentOrderId: orderId },
    });
    if (updated.count === 0) {
      throw new Error("Booking changed while creating the payment order.");
    }
  } catch (error) {
    console.error(
      `[bookings] payment order creation failed for ${created.reference}`,
      error instanceof Error ? error.name : "unknown",
    );
    await prisma.booking
      .updateMany({
        where: {
          id: created.bookingId,
          status: "PENDING",
          paymentStatus: { not: "PAID" },
        },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: "Could not initiate payment",
        },
      })
      .catch(() => undefined);
    return {
      ok: false,
      kind: "PAYMENT_FAILED",
      message: "We couldn't start the payment right now. Please try again in a moment.",
    };
  }

  // Send "booking received" email (never blocks or fails the booking).
  await sendBookingReceivedEmail({
    reference: created.reference,
    guestName: input.guest.name,
    guestEmail: input.guest.email.toLowerCase(),
    listingTitle: created.listingTitle,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    nights: created.nights,
    adults: input.adults,
    children: input.children,
    infants: input.infants,
    totalPaise: created.totalPaise,
    expiresAt: created.expiresAt,
  }).catch(() => undefined);

  return {
    ok: true,
    booking: {
      id: created.bookingId,
      reference: created.reference,
      expiresAt: created.expiresAt,
      totalPaise: created.totalPaise,
      nights: created.nights,
    },
    orderId,
    mock: provider.mock,
    keyId: provider.keyId,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Email helper from a stored booking
// ─────────────────────────────────────────────────────────────────────────────

type EmailBookingRow = {
  reference: string;
  guestName: string;
  guestEmail: string;
  checkIn: Date;
  checkOut: Date;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  totalPaise: number;
};

function bookingEmailInput(booking: EmailBookingRow, listing: { title: string }) {
  return {
    reference: booking.reference,
    guestName: booking.guestName,
    guestEmail: booking.guestEmail,
    listingTitle: listing.title,
    checkIn: toIsoDate(booking.checkIn),
    checkOut: toIsoDate(booking.checkOut),
    nights: booking.nights,
    adults: booking.adults,
    children: booking.children,
    infants: booking.infants,
    totalPaise: booking.totalPaise,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Verify payment: POST /api/payments/verify
// ─────────────────────────────────────────────────────────────────────────────

export type VerifyPaymentResult =
  | { ok: true; status: "CONFIRMED"; reference: string; alreadyConfirmed: boolean }
  | {
      ok: false;
      httpStatus: 400 | 404 | 409;
      code: "INVALID_SIGNATURE" | "NOT_FOUND" | "CONFLICT";
      message: string;
    };

export async function verifyBookingPayment(
  input: VerifyPaymentInput,
): Promise<VerifyPaymentResult> {
  const reference = normalizeReference(input.bookingReference);

  // Deliberately do NOT expire this booking before verifying: a signature-valid
  // payment that arrives a few seconds after the 15-minute window should still
  // confirm the stay rather than take money for a released hold.
  const booking = await prisma.booking.findUnique({
    where: { reference },
    include: { listing: { select: listingSelect } },
  });
  if (!booking) {
    return {
      ok: false,
      httpStatus: 404,
      code: "NOT_FOUND",
      message: "We couldn't find that booking.",
    };
  }

  const provider = getPaymentProvider();
  if (!booking.paymentOrderId || booking.paymentOrderId !== input.razorpayOrderId) {
    return {
      ok: false,
      httpStatus: 409,
      code: "CONFLICT",
      message: "This payment doesn't match this booking. Please restart checkout.",
    };
  }

  const validSignature = provider.verifyCheckoutSignature({
    orderId: input.razorpayOrderId,
    paymentId: input.razorpayPaymentId,
    signature: input.razorpaySignature,
  });
  if (!validSignature) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_SIGNATURE",
      message: "We couldn't verify this payment. If you were charged, contact support.",
    };
  }

  if (booking.status === "CONFIRMED" && booking.paymentStatus === "PAID") {
    return { ok: true, status: "CONFIRMED", reference, alreadyConfirmed: true };
  }

  if (booking.status !== "PENDING") {
    return {
      ok: false,
      httpStatus: 409,
      code: "CONFLICT",
      message:
        booking.status === "CANCELLED"
          ? "This booking hold has expired or was cancelled. Please book again."
          : "This booking can no longer be confirmed online.",
    };
  }

  const updated = await prisma.booking.updateMany({
    where: { id: booking.id, status: "PENDING" },
    data: {
      status: "CONFIRMED",
      paymentStatus: "PAID",
      paymentId: input.razorpayPaymentId,
      expiresAt: null,
    },
  });

  if (updated.count === 0) {
    const fresh = await prisma.booking.findUnique({
      where: { id: booking.id },
      select: { status: true, paymentStatus: true },
    });
    if (fresh?.status === "CONFIRMED" && fresh.paymentStatus === "PAID") {
      return { ok: true, status: "CONFIRMED", reference, alreadyConfirmed: true };
    }
    return {
      ok: false,
      httpStatus: 409,
      code: "CONFLICT",
      message: "This booking can no longer be confirmed online.",
    };
  }

  const policy = policyDetails(booking.listing.cancellationPolicy);
  await sendBookingConfirmedEmail({
    ...bookingEmailInput(booking, booking.listing),
    area: listingArea(booking.listing),
    address: listingFullAddress(booking.listing),
    checkInTime: booking.listing.checkInTime,
    checkOutTime: booking.listing.checkOutTime,
    policyLabel: policy.label,
    policySummary: policy.summary,
  }).catch(() => undefined);

  return { ok: true, status: "CONFIRMED", reference, alreadyConfirmed: false };
}

// ─────────────────────────────────────────────────────────────────────────────
// Razorpay webhook: POST /api/webhooks/razorpay
// ─────────────────────────────────────────────────────────────────────────────

export type WebhookOutcome = {
  received: true;
  eventId: string;
  eventType: string;
  outcome: string;
  duplicate?: boolean;
};

export async function handleRazorpayWebhook(params: {
  rawBody: string;
  eventIdHeader?: string | null;
  now?: Date;
}): Promise<WebhookOutcome | null> {
  const now = params.now ?? new Date();
  const provider = getPaymentProvider();
  const event = provider.parseWebhook(params.rawBody, params.eventIdHeader ?? null);
  if (!event) return null;

  const existing = await prisma.paymentWebhookEvent.findUnique({
    where: { eventId: event.eventId },
    select: { id: true },
  });
  if (existing) {
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      outcome: "DUPLICATE",
      duplicate: true,
    };
  }

  // Record the event first so a concurrent replay hits the unique event_id.
  let recordId: string;
  try {
    const record = await prisma.paymentWebhookEvent.create({
      data: {
        eventId: event.eventId,
        eventType: event.eventType,
        status: "PROCESSING",
        payload: {
          payment: event.payment ?? null,
          refund: event.refund ?? null,
        },
      },
      select: { id: true },
    });
    recordId = record.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        received: true,
        eventId: event.eventId,
        eventType: event.eventType,
        outcome: "DUPLICATE",
        duplicate: true,
      };
    }
    throw error;
  }

  try {
    const outcome = await processWebhookEvent(event.eventType, event, now);
    await prisma.paymentWebhookEvent.update({
      where: { id: recordId },
      data: {
        status: outcome.status,
        detail: outcome.detail,
        bookingReference: outcome.bookingReference,
      },
    });
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      outcome: outcome.outcome,
    };
  } catch (error) {
    // Let Razorpay retry: remove the processing row so the replay is handled.
    await prisma.paymentWebhookEvent
      .delete({ where: { id: recordId } })
      .catch(() => undefined);
    throw error;
  }
}

type ProcessedOutcome = {
  outcome: string;
  status: string;
  detail: string | null;
  bookingReference: string | null;
};

async function processWebhookEvent(
  eventType: string,
  event: NonNullable<ReturnType<ReturnType<typeof getPaymentProvider>["parseWebhook"]>>,
  now: Date,
): Promise<ProcessedOutcome> {
  if (eventType === "payment.captured") {
    const payment = event.payment;
    if (!payment || !payment.id) {
      return {
        outcome: "IGNORED",
        status: "IGNORED",
        detail: "Missing payment entity",
        bookingReference: null,
      };
    }

    const booking =
      (await prisma.booking.findFirst({
        where: { paymentId: payment.id },
        include: { listing: { select: listingSelect } },
      })) ??
      (payment.orderId
        ? await prisma.booking.findFirst({
            where: { paymentOrderId: payment.orderId },
            include: { listing: { select: listingSelect } },
          })
        : null);

    if (!booking) {
      return {
        outcome: "IGNORED_UNKNOWN_BOOKING",
        status: "IGNORED",
        detail: "No booking matches this order or payment",
        bookingReference: null,
      };
    }

    if (payment.amountPaise !== booking.totalPaise || payment.currency !== "INR") {
      return {
        outcome: "FLAGGED_AMOUNT_MISMATCH",
        status: "FLAGGED_AMOUNT_MISMATCH",
        detail: `Captured ${payment.amountPaise} ${payment.currency}; expected ${booking.totalPaise} INR`,
        bookingReference: booking.reference,
      };
    }

    if (booking.status === "CONFIRMED" && booking.paymentStatus === "PAID") {
      return {
        outcome: "ALREADY_CONFIRMED",
        status: "PROCESSED",
        detail: "Booking already confirmed and paid",
        bookingReference: booking.reference,
      };
    }

    if (booking.status !== "PENDING") {
      return {
        outcome: "FLAGGED_REVIEW",
        status: "FLAGGED_REVIEW",
        detail: `Payment captured for ${booking.status} booking`,
        bookingReference: booking.reference,
      };
    }

    const updated = await prisma.booking.updateMany({
      where: { id: booking.id, status: "PENDING" },
      data: {
        status: "CONFIRMED",
        paymentStatus: "PAID",
        paymentId: payment.id,
        expiresAt: null,
      },
    });

    if (updated.count === 0) {
      return {
        outcome: "ALREADY_CONFIRMED",
        status: "PROCESSED",
        detail: "Booking state changed concurrently",
        bookingReference: booking.reference,
      };
    }

    const policy = policyDetails(booking.listing.cancellationPolicy);
    await sendBookingConfirmedEmail({
      ...bookingEmailInput(booking, booking.listing),
      area: listingArea(booking.listing),
      address: listingFullAddress(booking.listing),
      checkInTime: booking.listing.checkInTime,
      checkOutTime: booking.listing.checkOutTime,
      policyLabel: policy.label,
      policySummary: policy.summary,
    }).catch(() => undefined);

    return {
      outcome: "CONFIRMED",
      status: "PROCESSED",
      detail: "Booking confirmed and marked paid",
      bookingReference: booking.reference,
    };
  }

  if (eventType === "payment.failed") {
    const payment = event.payment;
    if (!payment) {
      return {
        outcome: "IGNORED",
        status: "IGNORED",
        detail: "Missing payment entity",
        bookingReference: null,
      };
    }
    const booking =
      (payment.id
        ? await prisma.booking.findFirst({ where: { paymentId: payment.id } })
        : null) ??
      (payment.orderId
        ? await prisma.booking.findFirst({
            where: { paymentOrderId: payment.orderId },
          })
        : null);
    if (!booking) {
      return {
        outcome: "IGNORED_UNKNOWN_BOOKING",
        status: "IGNORED",
        detail: "No booking matches this order",
        bookingReference: null,
      };
    }
    if (booking.status !== "PENDING" || booking.paymentStatus === "PAID") {
      return {
        outcome: "IGNORED",
        status: "IGNORED",
        detail: `Booking is ${booking.status}/${booking.paymentStatus}`,
        bookingReference: booking.reference,
      };
    }
    // Keep PENDING so the 15-minute hold remains available for a retry.
    await prisma.booking.updateMany({
      where: {
        id: booking.id,
        status: "PENDING",
        paymentStatus: { not: "PAID" },
      },
      data: { paymentStatus: "FAILED" },
    });
    return {
      outcome: "PAYMENT_FAILED_RECORDED",
      status: "PROCESSED",
      detail: payment.errorDescription ?? payment.errorCode ?? "Payment failed",
      bookingReference: booking.reference,
    };
  }

  if (eventType === "refund.processed") {
    const refund = event.refund;
    if (!refund) {
      return {
        outcome: "IGNORED",
        status: "IGNORED",
        detail: "Missing refund entity",
        bookingReference: null,
      };
    }
    const booking =
      (refund.paymentId
        ? await prisma.booking.findFirst({ where: { paymentId: refund.paymentId } })
        : null) ??
      (refund.orderId
        ? await prisma.booking.findFirst({
            where: { paymentOrderId: refund.orderId },
          })
        : null);
    if (!booking) {
      return {
        outcome: "IGNORED_UNKNOWN_BOOKING",
        status: "IGNORED",
        detail: "No booking matches this refund",
        bookingReference: null,
      };
    }

    const nextPaymentStatus =
      refund.amountPaise >= booking.totalPaise ? "REFUNDED" : "PARTIALLY_REFUNDED";
    const previousStatus = booking.status;
    const listing = await prisma.listing.findUnique({
      where: { id: booking.listingId },
      select: { title: true },
    });

    if (previousStatus === "CONFIRMED" || previousStatus === "PENDING") {
      await prisma.booking.updateMany({
        where: { id: booking.id, status: previousStatus },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancellationReason: "Refund processed",
          paymentStatus: nextPaymentStatus,
        },
      });
    } else {
      await prisma.booking.updateMany({
        where: { id: booking.id },
        data: { paymentStatus: nextPaymentStatus },
      });
    }

    if (previousStatus === "CONFIRMED" && listing) {
      const refundPct =
        booking.totalPaise > 0
          ? Math.round((refund.amountPaise / booking.totalPaise) * 100)
          : 0;
      await sendBookingCancelledEmail({
        ...bookingEmailInput({ ...booking, guestEmail: booking.guestEmail }, listing),
        refundEligible: refund.amountPaise > 0,
        refundPct,
        reason: "Refund processed",
      }).catch(() => undefined);
    }

    return {
      outcome: nextPaymentStatus,
      status: "PROCESSED",
      detail: `Refund ${refund.id} of ${refund.amountPaise} paise`,
      bookingReference: booking.reference,
    };
  }

  return {
    outcome: "IGNORED",
    status: "IGNORED",
    detail: `Unhandled event type ${eventType}`,
    bookingReference: null,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Guest lookup + confirmation page + cancel + ICS
// ─────────────────────────────────────────────────────────────────────────────

type BookingWithListing = Prisma.BookingGetPayload<{
  include: {
    listing: {
      select: typeof listingSelect & {
        images: { select: { url: true; alt: true; isCover: true; position: true } };
      };
    };
  };
}>;

const lookupInclude = {
  listing: {
    select: {
      ...listingSelect,
      images: {
        select: { url: true, alt: true, isCover: true, position: true },
        orderBy: [{ isCover: "desc" as const }, { position: "asc" as const }],
      },
    },
  },
};

function coverFor(listing: {
  title: string;
  images: Array<{ url: string; alt: string | null }>;
}): { url: string; alt: string } | null {
  const first = listing.images[0];
  if (!first) return null;
  return { url: first.url, alt: first.alt ?? listing.title };
}

function toLookupResponse(booking: BookingWithListing): BookingLookupResponse {
  const listing = booking.listing;
  const policy = policyDetails(listing.cancellationPolicy);
  return {
    reference: booking.reference,
    status: booking.status as BookingStatusDto,
    paymentStatus: booking.paymentStatus as PaymentStatusDto,
    createdAt: booking.createdAt.toISOString(),
    expiresAt: booking.expiresAt ? booking.expiresAt.toISOString() : null,
    listing: {
      id: listing.id,
      slug: listing.slug,
      title: listing.title,
      city: listing.city,
      neighborhood: listing.neighborhood,
      area: listingArea(listing),
      cover: coverFor(listing),
      address: booking.status === "CONFIRMED" ? listingFullAddress(listing) : null,
      checkInTime: listing.checkInTime,
      checkOutTime: listing.checkOutTime,
      cancellationPolicy: listing.cancellationPolicy,
    },
    dates: {
      checkIn: toIsoDate(booking.checkIn),
      checkOut: toIsoDate(booking.checkOut),
      nights: booking.nights,
    },
    guests: {
      adults: booking.adults,
      children: booking.children,
      infants: booking.infants,
    },
    price: {
      nightlyTotalPaise: booking.nightlyTotalPaise,
      discountPaise: 0,
      extraGuestFeePaise: booking.extraGuestFeePaise,
      cleaningFeePaise: booking.cleaningFeePaise,
      serviceFeePaise: booking.serviceFeePaise,
      taxPaise: booking.taxPaise,
      totalPaise: booking.totalPaise,
      totalFormatted: formatINR(booking.totalPaise),
      currency: "INR",
    },
    policy,
  };
}

/** GET /api/bookings/:reference?email= — guest lookup (no enumeration). */
export async function lookupBooking(params: {
  reference: string;
  email: string;
  now?: Date;
}): Promise<BookingLookupResponse | null> {
  const now = params.now ?? new Date();
  const reference = normalizeReference(params.reference);
  await expireStaleHolds(now, { reference }).catch(() => undefined);

  const booking = await prisma.booking.findFirst({
    where: { reference, guestEmail: params.email.trim().toLowerCase() },
    include: lookupInclude,
  });
  return booking ? toLookupResponse(booking) : null;
}

export type BookingConfirmationData = BookingLookupResponse & {
  guestName: string;
  /** Cancellation window evaluated now (for the confirmation page action). */
  cancellation: {
    allowed: boolean;
    refundEligible: boolean;
    refundPct: number;
    message: string;
  };
  /** Whether the booking is still within its payment hold. */
  paymentOpen: boolean;
  /** Payment launch details for an open PENDING hold (null otherwise). */
  payment: {
    razorpayOrderId: string;
    razorpayKeyId: string;
    amountPaise: number;
    mock: boolean;
    prefill: { name: string; email: string; contact: string };
  } | null;
};

/** Confirmation page loader (reference is the secret; no email needed). */
export async function getBookingConfirmation(
  referenceInput: string,
  now: Date = new Date(),
): Promise<BookingConfirmationData | null> {
  const reference = normalizeReference(referenceInput);
  await expireStaleHolds(now, { reference }).catch(() => undefined);

  const booking = await prisma.booking.findUnique({
    where: { reference },
    include: lookupInclude,
  });
  if (!booking) return null;

  const base = toLookupResponse(booking as BookingWithListing);
  const decision = evaluateCancellation({
    policy: booking.listing.cancellationPolicy,
    checkIn: base.dates.checkIn,
    checkInTime: booking.listing.checkInTime,
    now,
  });
  const paymentOpen =
    booking.status === "PENDING" &&
    (booking.expiresAt === null || booking.expiresAt.getTime() > now.getTime());
  const provider = getPaymentProvider();
  const canPay = paymentOpen && Boolean(booking.paymentOrderId);

  return {
    ...base,
    guestName: booking.guestName,
    cancellation: {
      allowed: decision.allowed,
      refundEligible: decision.refundEligible,
      refundPct: decision.refundPct,
      message: decision.message,
    },
    paymentOpen,
    payment: canPay
      ? {
          razorpayOrderId: booking.paymentOrderId as string,
          razorpayKeyId: provider.keyId,
          amountPaise: booking.totalPaise,
          mock: provider.mock,
          prefill: {
            name: booking.guestName,
            email: booking.guestEmail,
            contact: booking.guestPhone ?? "",
          },
        }
      : null,
  };
}

export type CancelBookingResult =
  | { ok: true; result: CancelBookingResponse }
  | { ok: false; kind: "NOT_FOUND" }
  | { ok: false; kind: "NOT_ALLOWED"; message: string }
  | { ok: false; kind: "CONFLICT"; message: string };

/** POST /api/bookings/:reference/cancel — guest self-cancel within policy. */
export async function cancelBooking(params: {
  reference: string;
  reason?: string;
  now?: Date;
}): Promise<CancelBookingResult> {
  const now = params.now ?? new Date();
  const reference = normalizeReference(params.reference);
  await expireStaleHolds(now, { reference }).catch(() => undefined);

  const booking = await prisma.booking.findUnique({
    where: { reference },
    include: { listing: { select: listingSelect } },
  });
  if (!booking) return { ok: false, kind: "NOT_FOUND" };

  if (booking.status !== "CONFIRMED") {
    const message =
      booking.status === "CANCELLED"
        ? "This booking is already cancelled."
        : booking.status === "PENDING"
          ? "This booking isn't confirmed yet. Complete payment or let the hold expire."
          : "This booking can no longer be cancelled online.";
    return { ok: false, kind: "NOT_ALLOWED", message };
  }

  const decision = evaluateCancellation({
    policy: booking.listing.cancellationPolicy as CancellationPolicyKey,
    checkIn: toIsoDate(booking.checkIn),
    checkInTime: booking.listing.checkInTime,
    now,
  });
  if (!decision.allowed) {
    return { ok: false, kind: "NOT_ALLOWED", message: decision.message };
  }

  const reason = params.reason?.trim() || "Cancelled by guest";
  const updated = await prisma.booking.updateMany({
    where: { id: booking.id, status: "CONFIRMED" },
    data: {
      status: "CANCELLED",
      cancelledAt: now,
      cancellationReason: reason,
    },
  });
  if (updated.count === 0) {
    return {
      ok: false,
      kind: "CONFLICT",
      message:
        "This booking changed while we cancelled it. Please refresh and try again.",
    };
  }

  await sendBookingCancelledEmail({
    ...bookingEmailInput(booking, booking.listing),
    refundEligible: decision.refundEligible,
    refundPct: decision.refundPct,
    reason,
  }).catch(() => undefined);

  return {
    ok: true,
    result: { status: "CANCELLED", refundEligible: decision.refundEligible },
  };
}

/** Calendar download for GET /api/bookings/:reference/ics. */
export async function getBookingIcs(
  referenceInput: string,
  now: Date = new Date(),
): Promise<{ ics: string; reference: string } | null> {
  const reference = normalizeReference(referenceInput);
  const booking = await prisma.booking.findUnique({
    where: { reference },
    include: { listing: { select: listingSelect } },
  });
  if (!booking) return null;

  const listing = booking.listing;
  const checkIn = toIsoDate(booking.checkIn);
  const checkOut = toIsoDate(booking.checkOut);
  const guests = formatGuestsLabel({
    adults: booking.adults,
    children: booking.children,
    infants: booking.infants,
  });
  const location = [
    booking.status === "CONFIRMED" ? listing.addressLine : null,
    listing.neighborhood,
    listing.city,
  ]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(", ");

  const ics = buildBookingIcs({
    bookingId: booking.id,
    reference: booking.reference,
    title: listing.title,
    location,
    description: `Booking ${booking.reference} · ${formatDateRangeIST(checkIn, checkOut)} · ${booking.nights} ${
      booking.nights === 1 ? "night" : "nights"
    } · ${guests} · Total ${formatINR(booking.totalPaise)}`,
    checkIn,
    checkOut,
    checkInTime: listing.checkInTime,
    checkOutTime: listing.checkOutTime,
    url: absoluteUrl(`/booking/${booking.reference}`),
    now,
  });
  return { ics, reference: booking.reference };
}

// ─────────────────────────────────────────────────────────────────────────────
// Checkout page loader
// ─────────────────────────────────────────────────────────────────────────────

export type CheckoutListing = {
  id: string;
  slug: string;
  title: string;
  city: string;
  neighborhood: string | null;
  region: string | null;
  maxGuests: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  cancellationPolicy: CancellationPolicyKey;
  checkInTime: string;
  checkOutTime: string;
  cover: { url: string; alt: string } | null;
};

/** Fresh published listing for /book/[listingId] (never cached). */
export async function getCheckoutListing(
  listingRef: string,
): Promise<CheckoutListing | null> {
  const listing = await prisma.listing.findFirst({
    where: { status: "PUBLISHED", ...listingLookup(listingRef) },
    select: {
      ...listingSelect,
      images: {
        select: { url: true, alt: true, isCover: true, position: true },
        orderBy: [{ isCover: "desc" }, { position: "asc" }],
      },
    },
  });
  if (!listing) return null;
  return {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    city: listing.city,
    neighborhood: listing.neighborhood,
    region: listing.region,
    maxGuests: listing.maxGuests,
    basePricePaise: listing.basePricePaise,
    cleaningFeePaise: listing.cleaningFeePaise,
    extraGuestFeePaise: listing.extraGuestFeePaise,
    includedGuests: listing.includedGuests,
    minNights: listing.minNights,
    maxNights: listing.maxNights,
    advanceNoticeDays: listing.advanceNoticeDays,
    cancellationPolicy: listing.cancellationPolicy as CancellationPolicyKey,
    checkInTime: listing.checkInTime,
    checkOutTime: listing.checkOutTime,
    cover: coverFor(listing),
  };
}
