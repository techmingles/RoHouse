/**
 * Pure slug helpers for admin listing create / duplicate
 * (`lib/admin-listings.ts` handles DB uniqueness around these).
 */

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/** e.g. `goa-casa-anjuna-sunlit-2bhk-` → clipped to a safe slug length. */
export function buildListingSlug(title: string, city: string): string {
  const combined = [city, title]
    .map((part) => slugify(part))
    .filter(Boolean)
    .join("-");
  const trimmed = combined.slice(0, 90).replace(/-+$/g, "");
  return trimmed || "stay";
}

/** `-copy`, `-copy-2`, `-copy-3`, ... for duplicate listings. */
export function copySlugFor(slug: string, attempt: number): string {
  return attempt <= 0 ? `${slug}-copy` : `${slug}-copy-${attempt + 1}`;
}

/** `-2`, `-3`, ... suffix for collision handling on freshly generated slugs. */
export function numberedSlug(base: string, attempt: number): string {
  return attempt <= 0 ? base : `${base}-${attempt + 1}`;
}
