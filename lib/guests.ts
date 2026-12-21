/** Guest count helpers shared by the search bar, search results and filters. */

export type GuestCounts = {
  adults: number;
  children: number;
  infants: number;
};

export const DEFAULT_GUESTS: GuestCounts = { adults: 2, children: 0, infants: 0 };

export const MAX_SEARCH_GUESTS = 16;

/** Human summary e.g. "2 guests", "2 guests · 1 infant". */
export function formatGuestsLabel(guests: GuestCounts): string {
  const total = guests.adults + guests.children;
  const parts = [`${total} ${total === 1 ? "guest" : "guests"}`];
  if (guests.infants > 0) {
    parts.push(`${guests.infants} ${guests.infants === 1 ? "infant" : "infants"}`);
  }
  return parts.join(" · ");
}
