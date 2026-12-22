import { revalidateTag } from "next/cache";

/** Tag shared by every cached public listing read (home, search facets, detail, similar, sitemap). */
export const LISTINGS_CACHE_TAG = "listings";

/**
 * Invalidate all public reads tagged `listings` after an admin mutation.
 *
 * `{ expire: 0 }` means stale content is never served: the next public request
 * blocks on a fresh read, so publishing/editing/archiving a listing is visible
 * immediately on the public site. (Route Handlers cannot use `updateTag`, which
 * is Server-Action-only, so `revalidateTag` with `expire: 0` is the documented
 * equivalent.)
 */
export function invalidateListingsCache(): void {
  revalidateTag(LISTINGS_CACHE_TAG, { expire: 0 });
}
