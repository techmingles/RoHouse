"use client";

import { useMemo } from "react";
import { AlertCircle, Check, ImagePlus, Loader2, Save } from "lucide-react";
import { ImageUploader } from "@/components/admin/image-uploader";
import { SeasonalOverrides } from "@/components/admin/seasonal-overrides";
import {
  Field,
  NumberField,
  TextareaField,
  TextField,
} from "@/components/admin/form-fields";
import { AmenityIcon } from "@/components/listing/amenity-icon";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  AdminImageDto,
  AdminListingDto,
  AdminOverrideDto,
  AmenityOption,
} from "@/lib/admin/listings";
import type { ListingFormValues } from "@/lib/admin/listing-form";
import { CANCELLATION_POLICIES, type CancellationPolicyKey } from "@/lib/constants";
import type { PropertyType } from "@/lib/generated/prisma/enums";
import { cn, formatINR } from "@/lib/utils";

export type ChangeField = <K extends keyof ListingFormValues>(
  key: K,
  value: ListingFormValues[K],
) => void;

const PROPERTY_TYPE_OPTIONS: Array<{ value: PropertyType; label: string }> = [
  { value: "APARTMENT", label: "Apartment" },
  { value: "STUDIO", label: "Studio" },
  { value: "VILLA", label: "Villa" },
  { value: "HOUSE", label: "House" },
  { value: "ROOM", label: "Private room" },
  { value: "LOFT", label: "Loft" },
];

const AMENITY_CATEGORY_LABELS: Record<string, string> = {
  essentials: "Essentials",
  features: "Features",
  safety: "Safety",
  accessibility: "Accessibility",
};

const CANCELLATION_KEYS: CancellationPolicyKey[] = ["FLEXIBLE", "MODERATE", "STRICT"];

// ─────────────────────────────────────────────────────────────────────────────
// Step 1 - Basics
// ─────────────────────────────────────────────────────────────────────────────

export function BasicsStep({
  values,
  errors,
  onChange,
}: {
  values: ListingFormValues;
  errors: Record<string, string>;
  onChange: ChangeField;
}) {
  const descriptionLength = values.description.trim().length;
  return (
    <div className="flex flex-col gap-5">
      <TextField
        id="listing-title"
        label="Listing title"
        required
        value={values.title}
        onChange={(event) => onChange("title", event.target.value)}
        maxLength={120}
        placeholder="e.g. Sunlit 2BHK with balcony near Candolim beach"
        error={errors.title}
        hint="At least 10 characters when you publish. Guests see this first."
      />

      <Field
        id="listing-property-type"
        label="Property type"
        required
        error={errors.propertyType}
      >
        <Select
          value={values.propertyType}
          onValueChange={(value) => onChange("propertyType", value as PropertyType)}
        >
          <SelectTrigger
            id="listing-property-type"
            className="h-10 w-full border-input bg-transparent"
            aria-invalid={Boolean(errors.propertyType) || undefined}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PROPERTY_TYPE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <TextareaField
        id="listing-description"
        label="Description"
        required
        value={values.description}
        onChange={(event) => onChange("description", event.target.value)}
        rows={7}
        maxLength={5000}
        placeholder="Describe the space, the neighbourhood, and what makes this stay special."
        error={errors.description}
        hint={`${descriptionLength} characters - write at least 60 to publish.`}
      />

      <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4">
        <div>
          <Label htmlFor="listing-featured" className="text-sm font-medium">
            Feature this stay
          </Label>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Featured stays can appear in the home page spotlight after publishing.
          </p>
        </div>
        <Switch
          id="listing-featured"
          checked={values.isFeatured}
          onCheckedChange={(checked) => onChange("isFeatured", checked)}
        />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2 - Location
// ─────────────────────────────────────────────────────────────────────────────

export function LocationStep({
  values,
  errors,
  onChange,
}: {
  values: ListingFormValues;
  errors: Record<string, string>;
  onChange: ChangeField;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <TextField
        id="listing-city"
        label="City"
        required
        value={values.city}
        onChange={(event) => onChange("city", event.target.value)}
        maxLength={80}
        placeholder="e.g. Goa"
        error={errors.city}
      />
      <TextField
        id="listing-region"
        label="State / region"
        required
        value={values.region}
        onChange={(event) => onChange("region", event.target.value)}
        maxLength={80}
        placeholder="e.g. Goa"
        error={errors.region}
        hint="Needed on the publish checklist."
      />
      <TextField
        id="listing-neighborhood"
        label="Neighbourhood"
        required
        value={values.neighborhood}
        onChange={(event) => onChange("neighborhood", event.target.value)}
        maxLength={120}
        placeholder="e.g. Candolim"
        error={errors.neighborhood}
        className="sm:col-span-2"
        hint="Shown publicly instead of the exact address."
      />
      <TextField
        id="listing-address"
        label="Address line"
        optional
        value={values.addressLine}
        onChange={(event) => onChange("addressLine", event.target.value)}
        maxLength={200}
        placeholder="House / flat, street, landmark"
        error={errors.addressLine}
        className="sm:col-span-2"
        hint="Private - only shared with guests after a booking is confirmed."
      />
      <TextField
        id="listing-postal"
        label="PIN code"
        optional
        value={values.postalCode}
        onChange={(event) => onChange("postalCode", event.target.value)}
        inputMode="numeric"
        maxLength={6}
        placeholder="e.g. 403515"
        error={errors.postalCode}
        hint="6-digit Indian PIN code."
      />
      <TextField
        id="listing-country"
        label="Country code"
        required
        value={values.country}
        onChange={(event) => onChange("country", event.target.value.toUpperCase())}
        maxLength={2}
        placeholder="IN"
        error={errors.country}
        hint="Two-letter ISO code. RoHouse launches in India (IN)."
      />
      <TextField
        id="listing-latitude"
        label="Latitude"
        optional
        value={values.latitude}
        onChange={(event) => onChange("latitude", event.target.value)}
        inputMode="decimal"
        placeholder="e.g. 15.5188"
        error={errors.latitude}
        hint="Used to place the stay on the map (-90 to 90)."
      />
      <TextField
        id="listing-longitude"
        label="Longitude"
        optional
        value={values.longitude}
        onChange={(event) => onChange("longitude", event.target.value)}
        inputMode="decimal"
        placeholder="e.g. 73.7625"
        error={errors.longitude}
        hint="Used to place the stay on the map (-180 to 180)."
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 3 - Capacity
// ─────────────────────────────────────────────────────────────────────────────

export function CapacityStep({
  values,
  errors,
  onChange,
}: {
  values: ListingFormValues;
  errors: Record<string, string>;
  onChange: ChangeField;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <NumberField
        id="listing-max-guests"
        label="Max guests"
        required
        value={values.maxGuests}
        onChange={(value) => onChange("maxGuests", value)}
        min={1}
        max={50}
        error={errors.maxGuests}
        hint="Total sleeping capacity, including children (infants not counted)."
      />
      <NumberField
        id="listing-included-guests"
        label="Guests included in base price"
        required
        value={values.includedGuests}
        onChange={(value) => onChange("includedGuests", value)}
        min={1}
        max={50}
        error={errors.includedGuests}
        hint="Extra guests beyond this pay the extra-guest fee."
      />
      <NumberField
        id="listing-bedrooms"
        label="Bedrooms"
        required
        value={values.bedrooms}
        onChange={(value) => onChange("bedrooms", value)}
        min={0}
        max={50}
        error={errors.bedrooms}
        hint="Use 0 for a studio."
      />
      <NumberField
        id="listing-beds"
        label="Beds"
        required
        value={values.beds}
        onChange={(value) => onChange("beds", value)}
        min={0}
        max={50}
        error={errors.beds}
      />
      <NumberField
        id="listing-bathrooms"
        label="Bathrooms"
        required
        value={values.bathrooms}
        onChange={(value) => onChange("bathrooms", value)}
        min={0.5}
        max={50}
        step={0.5}
        error={errors.bathrooms}
        hint="Half baths like 1.5 are fine."
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 4 - Pricing
// ─────────────────────────────────────────────────────────────────────────────

export function PricingStep({
  values,
  errors,
  onChange,
}: {
  values: ListingFormValues;
  errors: Record<string, string>;
  onChange: ChangeField;
}) {
  const nightlyPaise = Math.max(0, Math.round((values.basePriceRupees || 0) * 100));
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <NumberField
          id="listing-base-price"
          label="Nightly base rate"
          required
          prefix="₹"
          value={values.basePriceRupees}
          onChange={(value) => onChange("basePriceRupees", value)}
          min={1}
          step={100}
          error={errors.basePricePaise}
          hint="Guests see this as the 'from' price. Minimum ₹1 per night."
        />
        <NumberField
          id="listing-cleaning-fee"
          label="Cleaning fee"
          optional
          prefix="₹"
          value={values.cleaningFeeRupees}
          onChange={(value) => onChange("cleaningFeeRupees", value)}
          min={0}
          step={50}
          error={errors.cleaningFeePaise}
          hint="One-time fee per booking. Leave 0 for none."
        />
        <NumberField
          id="listing-extra-guest-fee"
          label="Extra guest fee / night"
          optional
          prefix="₹"
          value={values.extraGuestFeeRupees}
          onChange={(value) => onChange("extraGuestFeeRupees", value)}
          min={0}
          step={50}
          error={errors.extraGuestFeePaise}
          hint="Per guest per night beyond the included guests."
        />
        <div className="hidden sm:block" aria-hidden />
        <NumberField
          id="listing-weekly-discount"
          label="Weekly discount"
          optional
          suffix="%"
          value={values.weeklyDiscountPct}
          onChange={(value) => onChange("weeklyDiscountPct", value)}
          min={0}
          max={50}
          step={1}
          error={errors.weeklyDiscountPct}
          hint="For stays of 7+ nights. Between 0 and 50%."
        />
        <NumberField
          id="listing-monthly-discount"
          label="Monthly discount"
          optional
          suffix="%"
          value={values.monthlyDiscountPct}
          onChange={(value) => onChange("monthlyDiscountPct", value)}
          min={0}
          max={50}
          step={1}
          error={errors.monthlyDiscountPct}
          hint="For stays of 28+ nights. Between 0 and 50%."
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm">
        <span className="text-muted-foreground">Guests will see </span>
        <span className="font-semibold text-foreground">
          from {formatINR(nightlyPaise)} / night
        </span>
        <span className="text-muted-foreground">
          {" "}
          - add seasonal rates for festivals and peak dates in the next steps.
        </span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 5 - Photos
// ─────────────────────────────────────────────────────────────────────────────

export function PhotosStep({
  listingId,
  images,
  errors,
  creatingDraft,
  onEnsureDraft,
  onListing,
}: {
  listingId: string | null;
  images: AdminImageDto[];
  errors: Record<string, string>;
  creatingDraft: boolean;
  onEnsureDraft: () => void;
  onListing: (listing: AdminListingDto) => void;
}) {
  return (
    <div className="space-y-4">
      {errors.images ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{errors.images}</span>
        </div>
      ) : null}

      {listingId ? (
        <ImageUploader listingId={listingId} images={images} onListing={onListing} />
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 px-4 py-12 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-card text-primary shadow-sm">
            <ImagePlus className="size-5" aria-hidden />
          </span>
          <p className="mt-3 text-sm font-medium text-foreground">
            Save your draft to add photos
          </p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
            Photos attach to the listing record, so we create the draft first. Your
            basics and location need to be filled in.
          </p>
          <Button
            type="button"
            className="mt-4"
            onClick={onEnsureDraft}
            disabled={creatingDraft}
          >
            {creatingDraft ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Creating draft...
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden />
                Save draft &amp; add photos
              </>
            )}
          </Button>
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        At least 3 photos are needed to publish. Hover or focus a photo to edit its alt
        text; the first photo is the cover shown in search results.
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 6 - Amenities
// ─────────────────────────────────────────────────────────────────────────────

export function AmenitiesStep({
  values,
  errors,
  amenities,
  onToggle,
}: {
  values: ListingFormValues;
  errors: Record<string, string>;
  amenities: AmenityOption[];
  onToggle: (key: string) => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, AmenityOption[]>();
    for (const amenity of amenities) {
      const list = map.get(amenity.category) ?? [];
      list.push(amenity);
      map.set(amenity.category, list);
    }
    return Array.from(map.entries());
  }, [amenities]);

  const selectedCount = values.amenities.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-xs">
        <span className="font-medium text-foreground">{selectedCount} selected</span>
        <span className="text-muted-foreground">
          {selectedCount >= 3
            ? "Meets the minimum of 3 amenities."
            : `Select at least ${3 - selectedCount} more to publish.`}
        </span>
      </div>
      {errors.amenities ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {errors.amenities}
        </p>
      ) : null}

      {amenities.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          The amenity catalogue is empty. Run the seed script to load the standard
          amenities.
        </p>
      ) : (
        groups.map(([category, items]) => (
          <div key={category}>
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {AMENITY_CATEGORY_LABELS[category] ?? category}
            </h3>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((amenity) => {
                const selected = values.amenities.includes(amenity.key);
                return (
                  <button
                    key={amenity.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onToggle(amenity.key)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                      selected
                        ? "border-primary bg-primary-soft text-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground",
                    )}
                  >
                    <AmenityIcon
                      icon={amenity.icon}
                      className={cn(
                        "size-4 shrink-0",
                        selected ? "text-primary" : "text-muted-foreground",
                      )}
                    />
                    <span className="flex-1">{amenity.label}</span>
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded border",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card",
                      )}
                    >
                      {selected ? <Check className="size-3" aria-hidden /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 7 - Rules & seasons
// ─────────────────────────────────────────────────────────────────────────────

export function RulesStep({
  values,
  errors,
  onChange,
  listingId,
  overrides,
  onListing,
}: {
  values: ListingFormValues;
  errors: Record<string, string>;
  onChange: ChangeField;
  listingId: string | null;
  overrides: AdminOverrideDto[];
  onListing: (listing: AdminListingDto) => void;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Stay rules</h3>
        <div className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <NumberField
            id="listing-min-nights"
            label="Minimum nights"
            required
            value={values.minNights}
            onChange={(value) => onChange("minNights", value)}
            min={1}
            max={365}
            error={errors.minNights}
          />
          <NumberField
            id="listing-max-nights"
            label="Maximum nights"
            required
            value={values.maxNights}
            onChange={(value) => onChange("maxNights", value)}
            min={1}
            max={365}
            error={errors.maxNights}
            hint="Must be at least the minimum nights."
          />
          <NumberField
            id="listing-advance-notice"
            label="Advance notice (days)"
            required
            value={values.advanceNoticeDays}
            onChange={(value) => onChange("advanceNoticeDays", value)}
            min={0}
            max={365}
            error={errors.advanceNoticeDays}
            hint="How many days ahead guests can book. 0 allows same-day booking."
          />
          <div className="hidden sm:block" aria-hidden />
          <TextField
            id="listing-check-in-time"
            label="Check-in time"
            required
            type="time"
            value={values.checkInTime}
            onChange={(event) => onChange("checkInTime", event.target.value)}
            error={errors.checkInTime}
            hint="24-hour clock, Indian Standard Time."
          />
          <TextField
            id="listing-check-out-time"
            label="Check-out time"
            required
            type="time"
            value={values.checkOutTime}
            onChange={(event) => onChange("checkOutTime", event.target.value)}
            error={errors.checkOutTime}
            hint="24-hour clock, Indian Standard Time."
          />
        </div>
      </div>

      <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4">
        <div>
          <Label htmlFor="listing-instant-book" className="text-sm font-medium">
            Instant book
          </Label>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Let guests book instantly without waiting for approval. Leave off to review
            each request.
          </p>
        </div>
        <Switch
          id="listing-instant-book"
          checked={values.instantBook}
          onCheckedChange={(checked) => onChange("instantBook", checked)}
        />
      </div>

      <div>
        <p
          id="listing-cancellation-label"
          className="text-sm font-medium text-foreground"
        >
          Cancellation policy
        </p>
        <div
          role="radiogroup"
          aria-labelledby="listing-cancellation-label"
          className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {CANCELLATION_KEYS.map((key) => {
            const policy = CANCELLATION_POLICIES[key];
            const selected = values.cancellationPolicy === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange("cancellationPolicy", key)}
                className={cn(
                  "flex h-full flex-col rounded-xl border p-3 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  selected
                    ? "border-primary bg-primary-soft"
                    : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {policy.label}
                  </span>
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card",
                    )}
                  >
                    {selected ? <Check className="size-2.5" aria-hidden /> : null}
                  </span>
                </span>
                <span className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {policy.summary}
                </span>
              </button>
            );
          })}
        </div>
        {errors.cancellationPolicy ? (
          <p role="alert" className="mt-1.5 text-xs font-medium text-destructive">
            {errors.cancellationPolicy}
          </p>
        ) : null}
      </div>

      <div className="border-t border-border pt-5">
        {listingId ? (
          <SeasonalOverrides
            listingId={listingId}
            overrides={overrides}
            onListing={onListing}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Create the draft to add seasonal rates.
          </p>
        )}
      </div>
    </div>
  );
}
