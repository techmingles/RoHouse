"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_GUESTS,
  MAX_SEARCH_GUESTS,
  type GuestCounts,
} from "@/lib/guests";
import { isValidIsoDate, nightsBetween } from "@/lib/utils";

export type BookingSelection = {
  checkIn: string | null;
  checkOut: string | null;
};

type BookingContextValue = {
  selection: BookingSelection;
  guests: GuestCounts;
  maxGuests: number;
  selectDate: (isoDate: string) => void;
  selectRange: (checkIn: string, checkOut: string) => void;
  clearDates: () => void;
  setGuests: (next: GuestCounts) => void;
};

const BookingContext = createContext<BookingContextValue | null>(null);

/** Keep paying guests (adults + children) within the listing's max guests. */
export function clampGuests(next: GuestCounts, maxGuests: number): GuestCounts {
  const maxPaying = Math.max(1, maxGuests);
  let adults = Math.max(1, Math.trunc(Number.isFinite(next.adults) ? next.adults : 1));
  let children = Math.max(
    0,
    Math.trunc(Number.isFinite(next.children) ? next.children : 0),
  );
  if (adults > maxPaying) adults = maxPaying;
  if (adults + children > maxPaying) children = maxPaying - adults;
  const infants = Math.min(5, Math.max(0, Math.trunc(Number.isFinite(next.infants) ? next.infants : 0)));
  return { adults, children, infants };
}

function parseCount(value: string | null, fallback: number): number {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function BookingProvider({
  children,
  initialAdults = DEFAULT_GUESTS.adults,
  initialChildren = 0,
  initialInfants = 0,
  initialCheckIn = null,
  initialCheckOut = null,
  maxGuests = MAX_SEARCH_GUESTS,
  syncFromUrl = false,
}: {
  children: ReactNode;
  initialAdults?: number;
  initialChildren?: number;
  initialInfants?: number;
  initialCheckIn?: string | null;
  initialCheckOut?: string | null;
  maxGuests?: number;
  /** Listing detail page: prefill dates + guests from ?checkIn=&checkOut=&adults=… */
  syncFromUrl?: boolean;
}) {
  const [selection, setSelection] = useState<BookingSelection>(() => ({
    checkIn: initialCheckIn && isValidIsoDate(initialCheckIn) ? initialCheckIn : null,
    checkOut:
      initialCheckIn &&
      initialCheckOut &&
      isValidIsoDate(initialCheckIn) &&
      isValidIsoDate(initialCheckOut) &&
      nightsBetween(initialCheckIn, initialCheckOut) > 0
        ? initialCheckOut
        : null,
  }));
  const [guests, setGuestsState] = useState<GuestCounts>(() =>
    clampGuests(
      { adults: initialAdults, children: initialChildren, infants: initialInfants },
      maxGuests,
    ),
  );

  // Hydration-safe URL prefill (search → detail → Reserve keeps dates/guests).
  useEffect(() => {
    if (!syncFromUrl || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const checkIn = params.get("checkIn");
    const checkOut = params.get("checkOut");
    const hasDates = Boolean(
      checkIn && checkOut && isValidIsoDate(checkIn) && isValidIsoDate(checkOut),
    );
    const hasGuests = ["adults", "children", "infants"].some((key) =>
      params.has(key),
    );
    if (!hasDates && !hasGuests) return;
    if (hasDates && checkIn && checkOut && nightsBetween(checkIn, checkOut) > 0) {
      setSelection({ checkIn, checkOut });
    }
    if (hasGuests) {
      setGuestsState((previous) =>
        clampGuests(
          {
            adults: parseCount(params.get("adults"), previous.adults),
            children: parseCount(params.get("children"), previous.children),
            infants: parseCount(params.get("infants"), previous.infants),
          },
          maxGuests,
        ),
      );
    }
  }, [syncFromUrl, maxGuests]);

  const selectDate = useCallback((isoDate: string) => {
    setSelection((previous) => {
      if (!previous.checkIn || previous.checkOut) {
        return { checkIn: isoDate, checkOut: null };
      }
      if (isoDate <= previous.checkIn) {
        return { checkIn: isoDate, checkOut: null };
      }
      return { checkIn: previous.checkIn, checkOut: isoDate };
    });
  }, []);

  const selectRange = useCallback((checkIn: string, checkOut: string) => {
    if (
      isValidIsoDate(checkIn) &&
      isValidIsoDate(checkOut) &&
      nightsBetween(checkIn, checkOut) > 0
    ) {
      setSelection({ checkIn, checkOut });
    }
  }, []);

  const clearDates = useCallback(() => {
    setSelection({ checkIn: null, checkOut: null });
  }, []);

  const setGuests = useCallback(
    (next: GuestCounts) => {
      setGuestsState(clampGuests(next, maxGuests));
    },
    [maxGuests],
  );

  const value = useMemo<BookingContextValue>(
    () => ({
      selection,
      guests,
      maxGuests,
      selectDate,
      selectRange,
      clearDates,
      setGuests,
    }),
    [selection, guests, maxGuests, selectDate, selectRange, clearDates, setGuests],
  );

  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
}

export function useBooking(): BookingContextValue {
  const context = useContext(BookingContext);
  if (!context) {
    throw new Error("useBooking must be used within a BookingProvider");
  }
  return context;
}
