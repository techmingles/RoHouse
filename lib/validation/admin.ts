import { z } from "zod";
import { MAX_IMAGES_PER_LISTING } from "@/lib/constants";
import { isValidIsoDate, nightsBetween } from "@/lib/utils";
import { PROPERTY_TYPES } from "@/lib/validation/listings";

/**
 * Validation + publish rules for the admin listings API and the listing wizard.
 * Shared by route handlers, the service layer and client-side step checks.
 */

export const LISTING_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type ListingStatusValue = (typeof LISTING_STATUSES)[number];

export const CANCELLATION_POLICY_KEYS = ["FLEXIBLE", "MODERATE", "STRICT"] as const;

/** The 16 seeded amenities (see `prisma/seed.ts` / dev/03-database-schema.md). */
export const AMENITY_KEYS = [
  "wifi",
  "kitchen",
  "ac",
  "pool",
  "parking",
  "washer",
  "workspace",
  "pet_friendly",
  "tv",
  "heating",
  "elevator",
  "balcony",
  "gym",
  "breakfast",
  "power_backup",
  "geyser",
] as const;

export const HH_MM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

const isoDate = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), "Use a valid date in YYYY-MM-DD format");

const nonNegativePaise = z.number().int().min(0).max(1_000_000_000);

/** Complete listing field set (used as the base for create / update schemas). */
const listingShape = {
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters.")
    .max(120, "Title must be 120 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(5000, "Description must be 5,000 characters or fewer."),
  propertyType: z.enum(PROPERTY_TYPES),
  status: z.enum(LISTING_STATUSES),
  isFeatured: z.boolean(),
  addressLine: z.string().trim().max(200).nullable(),
  city: z.string().trim().min(2, "City is required.").max(80),
  /** Stored as `listings.region`. */
  region: z.string().trim().max(80).nullable(),
  /** API alias accepted from the spec's PATCH body (`state` → `region`). */
  state: z.string().trim().max(80).nullable(),
  country: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "Use a 2-letter country code.")
    .transform((value) => value.toUpperCase()),
  postalCode: z
    .string()
    .trim()
    .regex(/^$|^[1-9][0-9]{5}$/, "Use a valid 6-digit PIN code.")
    .nullable(),
  neighborhood: z.string().trim().max(120).nullable(),
  latitude: z
    .number()
    .min(-90, "Latitude must be between -90 and 90.")
    .max(90, "Latitude must be between -90 and 90.")
    .nullable(),
  longitude: z
    .number()
    .min(-180, "Longitude must be between -180 and 180.")
    .max(180, "Longitude must be between -180 and 180.")
    .nullable(),
  maxGuests: z
    .number()
    .int()
    .min(1, "Allow at least 1 guest.")
    .max(50, "Max guests is 50."),
  bedrooms: z.number().int().min(0).max(50),
  beds: z.number().int().min(0).max(50),
  bathrooms: z.number().min(0.5, "At least 0.5 bathrooms.").max(50),
  basePricePaise: z
    .number()
    .int()
    .min(100, "Nightly price must be at least ₹1.")
    .max(1_000_000_000),
  cleaningFeePaise: nonNegativePaise,
  extraGuestFeePaise: nonNegativePaise,
  includedGuests: z.number().int().min(1).max(50),
  weeklyDiscountPct: z.number().int().min(0).max(50),
  monthlyDiscountPct: z.number().int().min(0).max(50),
  minNights: z.number().int().min(1).max(365),
  maxNights: z.number().int().min(1).max(365),
  advanceNoticeDays: z.number().int().min(0).max(365),
  checkInTime: z.string().regex(HH_MM_PATTERN, "Use 24-hour HH:MM."),
  checkOutTime: z.string().regex(HH_MM_PATTERN, "Use 24-hour HH:MM."),
  instantBook: z.boolean(),
  cancellationPolicy: z.enum(CANCELLATION_POLICY_KEYS),
  amenities: z
    .array(z.enum(AMENITY_KEYS))
    .max(AMENITY_KEYS.length)
    .refine((keys) => new Set(keys).size === keys.length, "Amenities must be unique."),
};

function refineStayRules(
  value: { minNights?: number; maxNights?: number },
  ctx: z.RefinementCtx,
): void {
  if (
    value.minNights !== undefined &&
    value.maxNights !== undefined &&
    value.maxNights < value.minNights
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["maxNights"],
      message: "Max nights must be at least min nights.",
    });
  }
}

/** Full field schema (no refinements) - used for pick-based step validation. */
export const adminListingFieldsSchema = z.object(listingShape);

/** `PATCH /api/admin/listings/:id` body: every field is optional. */
export const adminListingUpdateSchema = z
  .object(listingShape)
  .partial()
  .superRefine(refineStayRules);

/** `POST /api/admin/listings` body: title, type and city required; rest optional. */
export const adminListingCreateSchema = z
  .object(listingShape)
  .partial()
  .extend({
    title: listingShape.title,
    propertyType: listingShape.propertyType,
    city: listingShape.city,
  })
  .superRefine(refineStayRules);

export type AdminListingUpdateInput = z.infer<typeof adminListingUpdateSchema>;
export type AdminListingCreateInput = z.infer<typeof adminListingCreateSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Wizard steps
// ─────────────────────────────────────────────────────────────────────────────

export const WIZARD_STEPS = [
  { id: "basics", label: "Basics", description: "Name, type and summary" },
  { id: "location", label: "Location", description: "Where guests will stay" },
  { id: "capacity", label: "Capacity", description: "Guests and rooms" },
  { id: "pricing", label: "Pricing", description: "Nightly rate and fees" },
  { id: "photos", label: "Photos", description: "Upload and arrange photos" },
  { id: "amenities", label: "Amenities", description: "What this stay offers" },
  { id: "rules", label: "Rules & seasons", description: "Stay rules and rates" },
  { id: "review", label: "Review", description: "Check and publish" },
] as const;

export type WizardStepId = (typeof WIZARD_STEPS)[number]["id"];

/** Parse a `?step=` search param into a wizard step id (unknown -> undefined). */
export function parseWizardStep(value: unknown): WizardStepId | undefined {
  if (typeof value !== "string") return undefined;
  return WIZARD_STEPS.some((item) => item.id === value)
    ? (value as WizardStepId)
    : undefined;
}

/** Per-step validation slices of the listing payload. */
export const wizardStepSchemas: Record<WizardStepId, z.ZodType> = {
  basics: adminListingFieldsSchema.pick({
    title: true,
    propertyType: true,
    description: true,
  }),
  location: adminListingFieldsSchema.pick({
    city: true,
    region: true,
    neighborhood: true,
    addressLine: true,
    postalCode: true,
    country: true,
    latitude: true,
    longitude: true,
  }),
  capacity: adminListingFieldsSchema.pick({
    maxGuests: true,
    bedrooms: true,
    beds: true,
    bathrooms: true,
    includedGuests: true,
  }),
  pricing: adminListingFieldsSchema.pick({
    basePricePaise: true,
    cleaningFeePaise: true,
    extraGuestFeePaise: true,
    weeklyDiscountPct: true,
    monthlyDiscountPct: true,
  }),
  photos: z.object({}),
  amenities: adminListingFieldsSchema.pick({ amenities: true }),
  rules: adminListingFieldsSchema
    .pick({
      minNights: true,
      maxNights: true,
      advanceNoticeDays: true,
      checkInTime: true,
      checkOutTime: true,
      instantBook: true,
      cancellationPolicy: true,
    })
    .superRefine(refineStayRules),
  review: z.object({}),
};

/** Flatten a Zod error to `{ fieldPath: message }` (first issue wins). */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!(key in errors)) errors[key] = issue.message;
  }
  return errors;
}

// ─────────────────────────────────────────────────────────────────────────────
// Publish checklist
// ─────────────────────────────────────────────────────────────────────────────

export const PUBLISH_RULES = {
  minTitleLength: 10,
  minDescriptionLength: 60,
  minPhotos: 3,
  minAmenities: 3,
} as const;

export type PublishChecklistInput = {
  title?: string | null;
  description?: string | null;
  city?: string | null;
  region?: string | null;
  neighborhood?: string | null;
  maxGuests?: number | null;
  bedrooms?: number | null;
  beds?: number | null;
  bathrooms?: number | null;
  basePricePaise?: number | null;
  minNights?: number | null;
  maxNights?: number | null;
  advanceNoticeDays?: number | null;
  imagesCount: number;
  amenitiesCount: number;
};

export type PublishChecklistItem = {
  key: string;
  label: string;
  ok: boolean;
  message: string;
  path: string;
};

function filled(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** Green/red checklist shown on wizard step 8 and enforced by the publish PATCH. */
export function getPublishChecklist(
  input: PublishChecklistInput,
): PublishChecklistItem[] {
  const minNights = input.minNights ?? 0;
  const maxNights = input.maxNights ?? 0;
  return [
    {
      key: "title",
      label: `Title is at least ${PUBLISH_RULES.minTitleLength} characters`,
      ok: (input.title ?? "").trim().length >= PUBLISH_RULES.minTitleLength,
      message: `Give the listing a descriptive title of at least ${PUBLISH_RULES.minTitleLength} characters.`,
      path: "title",
    },
    {
      key: "description",
      label: `Description is at least ${PUBLISH_RULES.minDescriptionLength} characters`,
      ok: (input.description ?? "").trim().length >= PUBLISH_RULES.minDescriptionLength,
      message: `Write a description of at least ${PUBLISH_RULES.minDescriptionLength} characters.`,
      path: "description",
    },
    {
      key: "location",
      label: "City, state and neighbourhood are filled in",
      ok: filled(input.city) && filled(input.region) && filled(input.neighborhood),
      message: "Add the city, state and neighbourhood before publishing.",
      path: "city",
    },
    {
      key: "capacity",
      label: "Capacity and rooms are set",
      ok:
        (input.maxGuests ?? 0) >= 1 &&
        (input.bedrooms ?? 0) >= 1 &&
        (input.beds ?? 0) >= 1 &&
        (input.bathrooms ?? 0) >= 1,
      message:
        "Set at least 1 guest, 1 bedroom, 1 bed and 1 bathroom before publishing.",
      path: "maxGuests",
    },
    {
      key: "pricing",
      label: "Nightly base price is set",
      ok: Number.isInteger(input.basePricePaise) && (input.basePricePaise ?? 0) > 0,
      message: "Set a nightly base price before publishing.",
      path: "basePricePaise",
    },
    {
      key: "rules",
      label: "Stay rules are consistent",
      ok:
        minNights >= 1 && maxNights >= minNights && (input.advanceNoticeDays ?? 0) >= 0,
      message: "Max nights must be at least min nights.",
      path: "maxNights",
    },
    {
      key: "photos",
      label: `At least ${PUBLISH_RULES.minPhotos} photos uploaded`,
      ok: input.imagesCount >= PUBLISH_RULES.minPhotos,
      message: `Upload at least ${PUBLISH_RULES.minPhotos} photos before publishing.`,
      path: "images",
    },
    {
      key: "amenities",
      label: `At least ${PUBLISH_RULES.minAmenities} amenities selected`,
      ok: input.amenitiesCount >= PUBLISH_RULES.minAmenities,
      message: `Select at least ${PUBLISH_RULES.minAmenities} amenities before publishing.`,
      path: "amenities",
    },
  ];
}

/** Failing checklist items in the API's `details.fields` shape (422 publish failures). */
export function failedPublishFields(
  input: PublishChecklistInput,
): Array<{ path: string; message: string }> {
  return getPublishChecklist(input)
    .filter((item) => !item.ok)
    .map((item) => ({ path: item.path, message: item.message }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Images, overrides, list query
// ─────────────────────────────────────────────────────────────────────────────

export const reorderImagesSchema = z.object({
  order: z
    .array(z.string().regex(UUID_RE, "Invalid image id."))
    .min(1, "Provide at least one image id.")
    .max(MAX_IMAGES_PER_LISTING),
});

export const imageAltSchema = z.object({
  alt: z.string().trim().max(200, "Alt text must be 200 characters or fewer."),
});

export const priceOverrideSchema = z
  .object({
    startDate: isoDate,
    endDate: isoDate,
    nightlyPricePaise: z
      .number()
      .int()
      .min(100, "Nightly price must be at least ₹1.")
      .max(1_000_000_000),
    minNights: z.number().int().min(1).max(365).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (nightsBetween(value.startDate, value.endDate) <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be after start date.",
      });
    }
  });

export type PriceOverrideInput = z.infer<typeof priceOverrideSchema>;

export const adminListingQuerySchema = z.object({
  status: z.enum(["ALL", ...LISTING_STATUSES]).default("ALL"),
  q: z.string().trim().max(120).default(""),
  city: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type AdminListingQuery = z.infer<typeof adminListingQuerySchema>;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Tolerant query parser for admin pages (bad filters fall back to defaults
 * rather than showing an error screen).
 */
export function parseAdminListingQuery(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): AdminListingQuery {
  const read = (key: string): string | undefined => {
    if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
    return firstString(params[key]);
  };
  const rawStatus = (read("status") ?? "").trim().toUpperCase();
  const status = (LISTING_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as ListingStatusValue)
    : "ALL";
  const rawPage = Number((read("page") ?? "1").trim());
  const page =
    Number.isFinite(rawPage) && Number.isInteger(rawPage) && rawPage >= 1
      ? Math.min(rawPage, 10_000)
      : 1;
  return {
    status,
    q: (read("q") ?? "").trim().slice(0, 120),
    city: (read("city") ?? "").trim().slice(0, 80),
    page,
  };
}

/** Build the query object for `adminListingQuerySchema` from URLSearchParams. */
export function adminQueryParamsToObject(
  params: URLSearchParams,
): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const key of ["status", "q", "city", "page"]) {
    const value = params.get(key);
    if (value !== null && value.trim() !== "") raw[key] = value.trim();
  }
  return raw;
}
