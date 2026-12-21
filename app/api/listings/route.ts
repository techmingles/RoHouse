import type { NextRequest } from "next/server";
import { apiError, jsonOk, validationError } from "@/lib/api";
import { listingSearchSchema, searchParamsToObject } from "@/lib/validation/listings";
import { searchListings } from "@/lib/search-listings";

/**
 * GET /api/listings — search published listings.
 * See dev/04-api-spec.md § Public endpoints.
 */
export async function GET(request: NextRequest) {
  const raw = searchParamsToObject(request.nextUrl.searchParams);
  const parsed = listingSearchSchema.safeParse(raw);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  try {
    const result = await searchListings(parsed.data);
    const hasDates = Boolean(parsed.data.checkIn && parsed.data.checkOut);
    return jsonOk(result, {
      cache: hasDates
        ? "no-store"
        : "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    });
  } catch (error) {
    console.error("GET /api/listings failed", error);
    return apiError(
      500,
      "INTERNAL",
      "Something went wrong on our side. Please try again.",
    );
  }
}
