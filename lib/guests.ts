/** Guest count helpers shared by the search bar, search results and filters. */

export type GuestCounts = {
  adults: number;
  children: number;
  infants: number;
};

export const DEFAULT_GUESTS: GuestCounts = { adults: 2, children: 0, infants: 0 };

export const MAX_SEARCH_GUESTS = 16;

/** Keep paying guests (adults + children) within a listing's max guests. */
export function clampGuests(next: GuestCounts, maxGuests: number): GuestCounts {
  const maxPaying = Math.max(1, maxGuests);
  let adults = Math.max(1, Math.trunc(Number.isFinite(next.adults) ? next.adults : 1));
  let children = Math.max(
    0,
    Math.trunc(Number.isFinite(next.children) ? next.children : 0),
  );
  if (adults > maxPaying) adults = maxPaying;
  if (adults + children > maxPaying) children = maxPaying - adults;
  const infants = Math.min(
    5,
    Math.max(0, Math.trunc(Number.isFinite(next.infants) ? next.infants : 0)),
  );
  return { adults, children, infants };
}

/** Human summary e.g. "2 guests", "2 guests · 1 infant". */
export function formatGuestsLabel(guests: GuestCounts): string {
  const total = guests.adults + guests.children;
  const parts = [`${total} ${total === 1 ? "guest" : "guests"}`];
  if (guests.infants > 0) {
    parts.push(`${guests.infants} ${guests.infants === 1 ? "infant" : "infants"}`);
  }
  return parts.join(" · ");
}
