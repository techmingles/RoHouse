import type { CancellationPolicyKey } from "@/lib/constants";
import type { CancellationPolicy, PropertyType } from "@/lib/generated/prisma/enums";
import {
  AMENITY_KEYS,
  getPublishChecklist,
  wizardStepSchemas,
  zodFieldErrors,
  type PublishChecklistItem,
  type WizardStepId,
} from "@/lib/validation/admin";

/**
 * Shared listing-wizard form model (client + server safe; no Prisma imports).
 * Money is held in whole rupees in the form and converted to integer paise for
 * the API payload.
 */

export type ListingFormValues = {
  title: string;
  description: string;
  propertyType: PropertyType;
  isFeatured: boolean;
  addressLine: string;
  city: string;
  region: string;
  country: string;
  postalCode: string;
  neighborhood: string;
  latitude: string;
  longitude: string;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  includedGuests: number;
  basePriceRupees: number;
  cleaningFeeRupees: number;
  extraGuestFeeRupees: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  checkInTime: string;
  checkOutTime: string;
  instantBook: boolean;
  cancellationPolicy: CancellationPolicyKey;
  amenities: string[];
};

/** Fields accepted by `PATCH /api/admin/listings/:id` from the wizard. */
export type AdminListingPayload = {
  title: string;
  description: string;
  propertyType: PropertyType;
  isFeatured: boolean;
  addressLine: string | null;
  city: string;
  region: string | null;
  country: string;
  postalCode: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  includedGuests: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  checkInTime: string;
  checkOutTime: string;
  instantBook: boolean;
  cancellationPolicy: CancellationPolicyKey;
  amenities: string[];
};

/** Shape needed to seed the form from an admin listing DTO. */
export type ListingFormSource = {
  title: string;
  description: string;
  propertyType: PropertyType;
  isFeatured: boolean;
  addressLine: string | null;
  city: string;
  region: string | null;
  country: string;
  postalCode: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  includedGuests: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  checkInTime: string;
  checkOutTime: string;
  instantBook: boolean;
  cancellationPolicy: CancellationPolicy;
  amenities: string[];
};

export const EMPTY_LISTING_FORM: ListingFormValues = {
  title: "",
  description: "",
  propertyType: "APARTMENT",
  isFeatured: false,
  addressLine: "",
  city: "",
  region: "",
  country: "IN",
  postalCode: "",
  neighborhood: "",
  latitude: "",
  longitude: "",
  maxGuests: 2,
  bedrooms: 1,
  beds: 1,
  bathrooms: 1,
  includedGuests: 2,
  basePriceRupees: 2500,
  cleaningFeeRupees: 0,
  extraGuestFeeRupees: 0,
  weeklyDiscountPct: 0,
  monthlyDiscountPct: 0,
  minNights: 1,
  maxNights: 30,
  advanceNoticeDays: 1,
  checkInTime: "13:00",
  checkOutTime: "11:00",
  instantBook: false,
  cancellationPolicy: "MODERATE",
  amenities: [],
};

function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

function toCoordText(value: number | null): string {
  return value === null ? "" : String(value);
}

export function toFormValues(listing: ListingFormSource): ListingFormValues {
  return {
    title: listing.title,
    description: listing.description,
    propertyType: listing.propertyType,
    isFeatured: listing.isFeatured,
    addressLine: listing.addressLine ?? "",
    city: listing.city,
    region: listing.region ?? "",
    country: listing.country,
    postalCode: listing.postalCode ?? "",
    neighborhood: listing.neighborhood ?? "",
    latitude: toCoordText(listing.latitude),
    longitude: toCoordText(listing.longitude),
    maxGuests: listing.maxGuests,
    bedrooms: listing.bedrooms,
    beds: listing.beds,
    bathrooms: listing.bathrooms,
    includedGuests: listing.includedGuests,
    basePriceRupees: toRupees(listing.basePricePaise),
    cleaningFeeRupees: toRupees(listing.cleaningFeePaise),
    extraGuestFeeRupees: toRupees(listing.extraGuestFeePaise),
    weeklyDiscountPct: listing.weeklyDiscountPct,
    monthlyDiscountPct: listing.monthlyDiscountPct,
    minNights: listing.minNights,
    maxNights: listing.maxNights,
    advanceNoticeDays: listing.advanceNoticeDays,
    checkInTime: listing.checkInTime,
    checkOutTime: listing.checkOutTime,
    instantBook: listing.instantBook,
    cancellationPolicy: listing.cancellationPolicy,
    amenities: [...listing.amenities],
  };
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function optionalCoord(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Convert form values (rupees) to the API payload (integer paise). */
export function toListingPayload(values: ListingFormValues): AdminListingPayload {
  const knownAmenities = new Set<string>(AMENITY_KEYS);
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    propertyType: values.propertyType,
    isFeatured: Boolean(values.isFeatured),
    addressLine: optionalText(values.addressLine),
    city: values.city.trim(),
    region: optionalText(values.region),
    country: values.country.trim().toUpperCase() || "IN",
    postalCode: optionalText(values.postalCode),
    neighborhood: optionalText(values.neighborhood),
    latitude: optionalCoord(values.latitude),
    longitude: optionalCoord(values.longitude),
    maxGuests: safeNumber(values.maxGuests),
    bedrooms: safeNumber(values.bedrooms),
    beds: safeNumber(values.beds),
    bathrooms: safeNumber(values.bathrooms),
    includedGuests: safeNumber(values.includedGuests),
    basePricePaise: Math.round(safeNumber(values.basePriceRupees) * 100),
    cleaningFeePaise: Math.round(safeNumber(values.cleaningFeeRupees) * 100),
    extraGuestFeePaise: Math.round(safeNumber(values.extraGuestFeeRupees) * 100),
    weeklyDiscountPct: safeNumber(values.weeklyDiscountPct),
    monthlyDiscountPct: safeNumber(values.monthlyDiscountPct),
    minNights: safeNumber(values.minNights),
    maxNights: safeNumber(values.maxNights),
    advanceNoticeDays: safeNumber(values.advanceNoticeDays),
    checkInTime: values.checkInTime.trim(),
    checkOutTime: values.checkOutTime.trim(),
    instantBook: Boolean(values.instantBook),
    cancellationPolicy: values.cancellationPolicy,
    amenities: [...new Set(values.amenities)].filter((key) => knownAmenities.has(key)),
  };
}

export type StepValidationResult = {
  ok: boolean;
  errors: Record<string, string>;
  payload: AdminListingPayload;
};

/** Validate the fields belonging to one wizard step using the API schemas. */
export function validateListingStep(
  step: WizardStepId,
  values: ListingFormValues,
): StepValidationResult {
  const payload = toListingPayload(values);
  const parsed = wizardStepSchemas[step].safeParse(payload);
  if (parsed.success) return { ok: true, errors: {}, payload };
  return { ok: false, errors: zodFieldErrors(parsed.error), payload };
}

/** Publish checklist for the Review step (same rules the server enforces). */
export function getFormPublishChecklist(
  values: ListingFormValues,
  imagesCount: number,
): PublishChecklistItem[] {
  const payload = toListingPayload(values);
  return getPublishChecklist({
    ...payload,
    imagesCount,
    amenitiesCount: payload.amenities.length,
  });
}
