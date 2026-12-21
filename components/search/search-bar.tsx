"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MapPin, Search, Users } from "lucide-react";
import { LAUNCH_CITIES } from "@/lib/constants";
import { DEFAULT_GUESTS, MAX_SEARCH_GUESTS } from "@/lib/guests";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  GuestStepper,
  formatGuestsLabel,
  type GuestCounts,
} from "@/components/search/guest-stepper";

export type SearchBarInitialValues = {
  destination?: string;
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  children?: number;
  infants?: number;
};

export type SearchBarProps = {
  maxGuests?: number;
  /** "hero" sits over the home hero; "results" sits at the top of /search. */
  variant?: "hero" | "results";
  /** Prefill from the current /search URL (results variant). */
  initialValues?: SearchBarInitialValues;
  /** Filter/sort URL params to carry over when the guest edits their search. */
  preserveParams?: Record<string, string>;
};

/**
 * Home hero + results header search bar.
 * Submits to /search with the URL params defined by GET /api/listings.
 */
export function SearchBar({
  maxGuests = MAX_SEARCH_GUESTS,
  variant = "hero",
  initialValues,
  preserveParams,
}: SearchBarProps) {
  const router = useRouter();
  const [destination, setDestination] = useState(initialValues?.destination ?? "");
  const [checkIn, setCheckIn] = useState(initialValues?.checkIn ?? "");
  const [checkOut, setCheckOut] = useState(initialValues?.checkOut ?? "");
  const [guests, setGuests] = useState<GuestCounts>({
    adults: initialValues?.adults ?? DEFAULT_GUESTS.adults,
    children: initialValues?.children ?? DEFAULT_GUESTS.children,
    infants: initialValues?.infants ?? DEFAULT_GUESTS.infants,
  });
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const payingGuests = guests.adults + guests.children;
  const guestLimit = Math.max(maxGuests, payingGuests);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkIn && !checkOut) {
      setError("Pick a check-out date to see stays for your dates.");
      return;
    }
    if (!checkIn && checkOut) {
      setError("Pick a check-in date to see stays for your dates.");
      return;
    }
    if (checkIn && checkOut && checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    setError(null);

    const params = new URLSearchParams();
    const place = destination.trim();
    if (place) params.set("destination", place);
    if (checkIn && checkOut) {
      params.set("checkIn", checkIn);
      params.set("checkOut", checkOut);
    }
    if (guests.adults !== 1) params.set("adults", String(guests.adults));
    if (guests.children > 0) params.set("children", String(guests.children));
    if (guests.infants > 0) params.set("infants", String(guests.infants));
    for (const [key, value] of Object.entries(preserveParams ?? {})) {
      if (value) params.set(key, value);
    }

    const qs = params.toString();
    router.push(qs ? `/search?${qs}` : "/search");
  }

  const formClassName =
    variant === "hero"
      ? "mx-auto mt-8 w-full max-w-4xl rounded-2xl border border-border bg-card p-2 text-left shadow-[var(--shadow-card)]"
      : "w-full rounded-2xl border border-border bg-card p-2 text-left shadow-[var(--shadow-card)]";

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      aria-label="Search stays"
      className={formClassName}
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[1.3fr_1.5fr_1fr_auto]">
        {/* Where */}
        <div className="rounded-xl px-3 py-2.5 transition-colors focus-within:bg-muted/60 sm:col-span-2 lg:col-span-1">
          <label
            htmlFor="search-destination"
            className="block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
          >
            Where
          </label>
          <div className="mt-0.5 flex items-center gap-1.5">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
            <input
              id="search-destination"
              name="destination"
              type="text"
              list="destination-options"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Goa, Jaipur, Mumbai…"
              autoComplete="off"
              className="w-full bg-transparent text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <datalist id="destination-options">
            {LAUNCH_CITIES.map((city) => (
              <option key={city.name} value={city.name} />
            ))}
          </datalist>
        </div>

        {/* Check in – out */}
        <div className="rounded-xl px-3 py-2.5 transition-colors focus-within:bg-muted/60 sm:border-l sm:border-border">
          <span className="block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            Check in – out
          </span>
          <div className="mt-0.5 flex items-center gap-2">
            <label htmlFor="search-checkin" className="sr-only">
              Check in
            </label>
            <input
              id="search-checkin"
              name="checkIn"
              type="date"
              value={checkIn}
              onChange={(event) => {
                setCheckIn(event.target.value);
                if (checkOut && event.target.value >= checkOut) setCheckOut("");
                if (error) setError(null);
              }}
              className="w-full min-w-0 bg-transparent text-sm font-medium text-foreground outline-none"
            />
            <span className="text-muted-foreground" aria-hidden>
              –
            </span>
            <label htmlFor="search-checkout" className="sr-only">
              Check out
            </label>
            <input
              id="search-checkout"
              name="checkOut"
              type="date"
              value={checkOut}
              min={checkIn || undefined}
              onChange={(event) => {
                setCheckOut(event.target.value);
                if (error) setError(null);
              }}
              className="w-full min-w-0 bg-transparent text-sm font-medium text-foreground outline-none"
            />
          </div>
        </div>

        {/* Guests */}
        <div className="rounded-xl px-3 py-2.5 transition-colors focus-within:bg-muted/60 sm:border-l sm:border-border">
          <span className="block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            Guests
          </span>
          <Popover open={guestsOpen} onOpenChange={setGuestsOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="mt-0.5 flex w-full items-center gap-1.5 text-left text-sm font-medium text-foreground"
                aria-label={`Guests: ${formatGuestsLabel(guests)}`}
              >
                <Users className="size-4 shrink-0 text-primary" aria-hidden />
                <span className="truncate">{formatGuestsLabel(guests)}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72">
              <GuestStepper
                value={guests}
                onChange={setGuests}
                maxGuests={guestLimit}
              />
            </PopoverContent>
          </Popover>
        </div>

        {/* Search */}
        <button
          type="submit"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98]"
        >
          <Search className="size-4" aria-hidden />
          Search
        </button>
      </div>
      {error && (
        <p role="alert" className="px-3 pt-2 pb-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
