import type { AdminListingQuery } from "@/lib/validation/admin";

/** Build `/admin/listings?...` URLs, omitting defaults so links stay clean. */
export function adminListingsHref(query: AdminListingQuery): string {
  const params = new URLSearchParams();
  if (query.status !== "ALL") params.set("status", query.status);
  if (query.q) params.set("q", query.q);
  if (query.city) params.set("city", query.city);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/admin/listings?${search}` : "/admin/listings";
}

export const ADMIN_LISTINGS_PAGE_SIZE = 10;
