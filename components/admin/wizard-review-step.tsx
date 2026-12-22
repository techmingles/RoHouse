"use client";

import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  ImageOff,
  Loader2,
  MapPin,
  Send,
  Star,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AdminImageDto, AmenityOption, FieldError } from "@/lib/admin/listings";
import { toListingPayload, type ListingFormValues } from "@/lib/admin/listing-form";
import { CANCELLATION_POLICIES } from "@/lib/constants";
import type { PublishChecklistItem } from "@/lib/validation/admin";
import type { ListingStatus } from "@/lib/generated/prisma/enums";
import { cn, formatINR } from "@/lib/utils";

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  APARTMENT: "Entire apartment",
  STUDIO: "Entire studio",
  VILLA: "Entire villa",
  HOUSE: "Entire house",
  ROOM: "Private room",
  LOFT: "Entire loft",
};

function formatBathrooms(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

type ReviewProps = {
  values: ListingFormValues;
  images: AdminImageDto[];
  amenities: AmenityOption[];
  status: ListingStatus;
  slug: string;
  checklist: PublishChecklistItem[];
  publishErrors: FieldError[];
  publishing: "publish" | "unpublish" | null;
  interacting: boolean;
  onJumpToPath: (path: string) => void;
  onPublish: () => void;
  onUnpublish: () => void;
};

/**
 * Step 8 of the listing wizard: a guest-facing preview card, the green/red
 * publish checklist and the Publish / Unpublish actions.
 */
export function WizardReviewStep({
  values,
  images,
  amenities,
  status,
  slug,
  checklist,
  publishErrors,
  publishing,
  interacting,
  onJumpToPath,
  onPublish,
  onUnpublish,
}: ReviewProps) {
  const payload = toListingPayload(values);
  const cover = images.find((image) => image.isCover) ?? images[0] ?? null;
  const place =
    [values.neighborhood.trim(), values.city.trim(), values.region.trim()]
      .filter(Boolean)
      .join(", ") || "Location not set";
  const policy = CANCELLATION_POLICIES[values.cancellationPolicy];
  const readyCount = checklist.filter((item) => item.ok).length;
  const allOk = readyCount === checklist.length;

  const amenityLabels = new Map(amenities.map((item) => [item.key, item.label]));
  const selectedAmenities = values.amenities;
  const facts = [
    `${values.maxGuests} ${values.maxGuests === 1 ? "guest" : "guests"}`,
    `${values.bedrooms} ${values.bedrooms === 1 ? "bedroom" : "bedrooms"}`,
    `${values.beds} ${values.beds === 1 ? "bed" : "beds"}`,
    `${formatBathrooms(values.bathrooms)} ${values.bathrooms === 1 ? "bath" : "baths"}`,
    `${values.minNights}-${values.maxNights} nights`,
  ];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      {/* Guest preview card */}
      <section
        aria-labelledby="guest-preview-heading"
        className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
      >
        <div className="border-b border-border px-4 py-3">
          <h3
            id="guest-preview-heading"
            className="text-sm font-semibold text-foreground"
          >
            Guest preview
          </h3>
          <p className="text-xs text-muted-foreground">
            How your stay card will look to guests.
          </p>
        </div>

        {cover ? (
          <div className="relative aspect-[16/10] w-full bg-muted">
            <Image
              src={cover.url}
              alt={cover.alt || values.title || "Listing photo"}
              fill
              sizes="(min-width: 1280px) 640px, 100vw"
              className="object-cover"
              unoptimized={cover.url.startsWith("/uploads/")}
            />
            <span className="absolute top-3 left-3 rounded-full bg-card/95 px-2.5 py-1 text-[11px] font-semibold text-foreground shadow-sm">
              Cover photo
            </span>
          </div>
        ) : (
          <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 bg-muted text-muted-foreground">
            <ImageOff className="size-7" aria-hidden />
            <p className="text-xs font-medium">No cover photo yet</p>
          </div>
        )}

        <div className="p-4 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                {PROPERTY_TYPE_LABELS[values.propertyType] ?? "Stay"} in{" "}
                {values.city.trim() || "your city"}
              </p>
              <h4 className="mt-0.5 text-base font-semibold text-foreground">
                {values.title.trim() || "Untitled stay"}
              </h4>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden />
                <span className="truncate">{place}</span>
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-base font-semibold text-foreground">
                {formatINR(payload.basePricePaise)}
              </p>
              <p className="text-[11px] text-muted-foreground">per night</p>
            </div>
          </div>

          <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
            {values.description.trim() ||
              "Your description will appear here. Tell guests what makes this stay special."}
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {facts.map((fact) => (
              <span
                key={fact}
                className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-foreground"
              >
                {fact}
              </span>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-medium text-primary">
              {policy.label} cancellation
            </span>
            {values.instantBook ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-foreground">
                <Zap className="size-3 text-primary" aria-hidden />
                Instant book
              </span>
            ) : null}
            {values.isFeatured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-foreground">
                <Star className="size-3 fill-primary text-primary" aria-hidden />
                Featured
              </span>
            ) : null}
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Amenities
            </p>
            {selectedAmenities.length === 0 ? (
              <p className="mt-1.5 text-xs text-muted-foreground">
                No amenities selected yet.
              </p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {selectedAmenities.slice(0, 10).map((key) => (
                  <span
                    key={key}
                    className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground"
                  >
                    {amenityLabels.get(key) ?? key.replace(/_/g, " ")}
                  </span>
                ))}
                {selectedAmenities.length > 10 ? (
                  <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                    +{selectedAmenities.length - 10} more
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Checklist + publish actions */}
      <div className="flex flex-col gap-4">
        <section
          aria-labelledby="publish-checklist-heading"
          className="rounded-xl border border-border bg-card shadow-sm"
        >
          <div className="border-b border-border px-4 py-3">
            <h3
              id="publish-checklist-heading"
              className="text-sm font-semibold text-foreground"
            >
              Publishing checklist
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {readyCount} of {checklist.length} requirements met
            </p>
          </div>
          <ul className="divide-y divide-border">
            {checklist.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onJumpToPath(item.path)}
                  disabled={interacting}
                  className="flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none disabled:opacity-60"
                >
                  {item.ok ? (
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-success"
                      aria-hidden
                    />
                  ) : (
                    <XCircle
                      className="mt-0.5 size-4 shrink-0 text-destructive"
                      aria-hidden
                    />
                  )}
                  <span
                    className={cn(
                      "flex-1 text-sm",
                      item.ok ? "text-muted-foreground" : "font-medium text-foreground",
                    )}
                  >
                    {item.label}
                  </span>
                  <span className="sr-only">
                    {item.ok ? "Requirement met" : "Requirement not met"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!allOk ? (
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              Tap a red item to jump to the step that fixes it.
            </p>
          ) : null}
        </section>

        <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
          {publishErrors.length > 0 ? (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
            >
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                We couldn&apos;t publish yet
              </p>
              <ul className="mt-1.5 space-y-1">
                {publishErrors.map((error, index) => (
                  <li
                    key={`${error.path}-${index}`}
                    className="flex items-start gap-1.5"
                  >
                    <span aria-hidden>-</span>
                    {error.path ? (
                      <button
                        type="button"
                        onClick={() => onJumpToPath(error.path)}
                        disabled={interacting}
                        className="text-left underline underline-offset-2 hover:text-foreground disabled:opacity-60"
                      >
                        {error.message}
                      </button>
                    ) : (
                      <span>{error.message}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {status === "PUBLISHED" ? (
            <>
              <p className="flex items-center gap-2 text-sm font-semibold text-success">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                This listing is live
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Edits you save here go live immediately. Unpublish to hide the stay from
                the public site.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {slug ? (
                  <Button asChild className="w-full">
                    <Link href={`/listings/${slug}`} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-4" aria-hidden />
                      View live listing
                    </Link>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={onUnpublish}
                  disabled={interacting}
                >
                  {publishing === "unpublish" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Unpublishing...
                    </>
                  ) : (
                    <>
                      <EyeOff className="size-4" aria-hidden />
                      Unpublish
                    </>
                  )}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-foreground">
                {status === "ARCHIVED" ? "Re-publish this stay?" : "Ready to go live?"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {allOk
                  ? "Everything on the checklist is done. Publishing makes this stay visible on the public site immediately."
                  : "Complete the red checklist items above first. You can still save your draft and come back later."}
              </p>
              <Button
                type="button"
                size="lg"
                className="mt-3 w-full"
                onClick={onPublish}
                disabled={interacting}
              >
                {publishing === "publish" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Publishing...
                  </>
                ) : (
                  <>
                    <Send className="size-4" aria-hidden />
                    Publish listing
                  </>
                )}
              </Button>
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                You can unpublish at any time.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
