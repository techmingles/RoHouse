"use client";

import { useEffect, useState } from "react";
import type {
  AlternativeRange,
  PriceQuote,
  PriceQuoteResponse,
} from "@/lib/booking-types";
import { isValidIsoDate, nightsBetween } from "@/lib/utils";

export type PriceQuoteState = {
  loading: boolean;
  quote: PriceQuote | null;
  error: string | null;
  alternatives: AlternativeRange[];
};

export const EMPTY_QUOTE_STATE: PriceQuoteState = {
  loading: false,
  quote: null,
  error: null,
  alternatives: [],
};

/**
 * Live server quote via POST /api/listings/:id/price. Re-runs whenever the
 * stay dates or guest counts change; stale responses are aborted.
 */
export function usePriceQuote(params: {
  listingId: string;
  checkIn: string | null;
  checkOut: string | null;
  adults: number;
  children: number;
  infants: number;
  enabled?: boolean;
}): PriceQuoteState {
  const {
    listingId,
    checkIn,
    checkOut,
    adults,
    children,
    infants,
    enabled = true,
  } = params;

  const hasRange = Boolean(enabled && checkIn && checkOut);
  const datesValid =
    hasRange && isValidIsoDate(checkIn as string) && isValidIsoDate(checkOut as string);
  const nights = datesValid
    ? nightsBetween(checkIn as string, checkOut as string)
    : NaN;
  const rangeValid = datesValid && Number.isFinite(nights) && nights > 0;
  const key = rangeValid
    ? `${listingId}|${checkIn}|${checkOut}|${adults}|${children}|${infants}`
    : null;

  const [result, setResult] = useState<{ key: string; state: PriceQuoteState } | null>(
    null,
  );

  useEffect(() => {
    if (!key || !checkIn || !checkOut) return;
    const controller = new AbortController();
    let active = true;

    fetch(`/api/listings/${encodeURIComponent(listingId)}/price`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkIn, checkOut, adults, children, infants }),
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          PriceQuoteResponse | { error?: { message?: string } } | null;
        if (!active) return;
        if (!data) {
          setResult({
            key,
            state: {
              loading: false,
              quote: null,
              error: "We couldn't price these dates. Please try again.",
              alternatives: [],
            },
          });
          return;
        }
        const body = data as PriceQuoteResponse;
        if (response.ok) {
          setResult({
            key,
            state: { loading: false, quote: body, error: null, alternatives: [] },
          });
          return;
        }
        const hasQuote = typeof body.totalPaise === "number";
        setResult({
          key,
          state: {
            loading: false,
            quote: hasQuote ? body : null,
            error:
              body.error?.message ?? "We couldn't price these dates. Please try again.",
            alternatives: body.error?.details?.alternatives ?? [],
          },
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setResult({
          key,
          state: {
            loading: false,
            quote: null,
            error: "We couldn't load your price. Check your connection and try again.",
            alternatives: [],
          },
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [key, listingId, checkIn, checkOut, adults, children, infants]);

  if (!hasRange) return EMPTY_QUOTE_STATE;
  if (!datesValid) {
    return {
      loading: false,
      quote: null,
      error: "Pick valid check-in and check-out dates.",
      alternatives: [],
    };
  }
  if (!rangeValid) {
    return {
      loading: false,
      quote: null,
      error: "Check-out must be after check-in.",
      alternatives: [],
    };
  }
  if (result && result.key === key) return result.state;
  return { loading: true, quote: null, error: null, alternatives: [] };
}
