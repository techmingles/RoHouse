import { apiError, jsonOk } from "@/lib/api";
import { getPublishedListing } from "@/lib/listing-detail";

/**
 * GET /api/listings/:slug — full published listing.
 * Preview mode for admins (`?preview=1`) arrives with auth in Phase 5.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slug || slug.length > 200) {
    return apiError(404, "NOT_FOUND", "We couldn't find that stay.");
  }

  try {
    const listing = await getPublishedListing(slug);
    if (!listing) {
      return apiError(404, "NOT_FOUND", "We couldn't find that stay.");
    }
    return jsonOk(listing);
  } catch (error) {
    console.error("GET /api/listings/:slug failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
