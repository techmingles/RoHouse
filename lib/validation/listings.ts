import { z } from "zod";
import { isValidIsoDate, nightsBetween } from "@/lib/utils";

export const PROPERTY_TYPES = [
  "APARTMENT",
  "STUDIO",
  "VILLA",
  "HOUSE",
  "ROOM",
  "LOFT",
] as const;

export const LISTING_SORTS = [
  "recommended",
  "price_asc",
  "price_desc",
  "newest",
  "rating",
] as const;

export type ListingSort = (typeof LISTING_SORTS)[number];

const isoDate = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), "Use a valid date in YYYY-MM-DD format");

const optionalCsv = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean),
  );

export const listingSearchSchema = z
  .object({
    destination: z.string().trim().max(120).optional(),
    checkIn: isoDate.optional(),
    checkOut: isoDate.optional(),
    adults: z.coerce.number().int().min(1).max(50).default(1),
    children: z.coerce.number().int().min(0).max(50).default(0),
    infants: z.coerce.number().int().min(0).max(20).default(0),
    /** ₹ per night, major units (e.g. 1000 = ₹1,000). */
    minPrice: z.coerce.number().int().min(0).max(10_000_000).optional(),
    maxPrice: z.coerce.number().int().min(0).max(10_000_000).optional(),
    amenities: optionalCsv,
    type: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? "")
          .split(",")
          .map((part) => part.trim().toUpperCase())
          .filter(Boolean),
      ),
    bedrooms: z.coerce.number().int().min(0).max(50).optional(),
    bathrooms: z.coerce.number().int().min(0).max(50).optional(),
    sort: z.enum(LISTING_SORTS).default("recommended"),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    perPage: z.coerce.number().int().min(1).max(48).default(24),
  })
  .superRefine((value, ctx) => {
    const hasCheckIn = Boolean(value.checkIn);
    const hasCheckOut = Boolean(value.checkOut);
    if (hasCheckIn !== hasCheckOut) {
      ctx.addIssue({
        code: "custom",
        path: [hasCheckIn ? "checkOut" : "checkIn"],
        message: "Provide both checkIn and checkOut, or neither.",
      });
    } else if (value.checkIn && value.checkOut) {
      const nights = nightsBetween(value.checkIn, value.checkOut);
      if (!Number.isFinite(nights) || nights <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["checkOut"],
          message: "Check-out must be after check-in.",
        });
      } else if (nights > 365) {
        ctx.addIssue({
          code: "custom",
          path: ["checkOut"],
          message: "Stays longer than 365 nights are not supported.",
        });
      }
    }
    if (
      value.minPrice !== undefined &&
      value.maxPrice !== undefined &&
      value.minPrice > value.maxPrice
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["maxPrice"],
        message: "maxPrice must be greater than or equal to minPrice.",
      });
    }
    for (const type of value.type) {
      if (!(PROPERTY_TYPES as readonly string[]).includes(type)) {
        ctx.addIssue({
          code: "custom",
          path: ["type"],
          message: `Unknown property type "${type}".`,
        });
      }
    }
    for (const key of value.amenities) {
      if (!/^[a-z0-9_]+$/.test(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["amenities"],
          message: `Invalid amenity key "${key}".`,
        });
      }
    }
  });

export type ListingSearchInput = z.infer<typeof listingSearchSchema>;

/**
 * Turn URLSearchParams into the raw object accepted by `listingSearchSchema`.
 * Empty query values are treated as absent so `?sort=` falls back to defaults.
 */
export function searchParamsToObject(params: URLSearchParams): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const key of [
    "destination",
    "checkIn",
    "checkOut",
    "adults",
    "children",
    "infants",
    "minPrice",
    "maxPrice",
    "amenities",
    "type",
    "bedrooms",
    "bathrooms",
    "sort",
    "page",
    "perPage",
  ]) {
    const value = params.get(key);
    if (value !== null && value.trim() !== "") raw[key] = value.trim();
  }
  return raw;
}
