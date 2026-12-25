import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { io } from "next/cache";
import {
  Bath,
  BedDouble,
  CalendarDays,
  Clock,
  Eye,
  MapPin,
  ShieldCheck,
  Star,
  Users,
  Zap,
} from "lucide-react";
import { ListingNotFound } from "@/components/admin/listing-not-found";
import { PreviewActions } from "@/components/admin/preview-actions";
import { StatusBadge } from "@/components/admin/status-badge";
import { AmenityGrid } from "@/components/listing/amenity-grid";
import { HostCard } from "@/components/listing/host-card";
import { ListingGallery } from "@/components/listing/listing-gallery";
import { getAdminListing, getAmenityCatalogue } from "@/lib/admin/listings";
import { CANCELLATION_POLICIES } from "@/lib/constants";
import type { ListingAmenityDto } from "@/lib/listing-detail";
import { isUuid } from "@/lib/validation/admin";
import { formatDateIST, formatINR, formatTimeLabel } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Listing preview",
  description: "Admin preview of a RoHouse listing before or after publishing.",
  robots: { index: false, follow: false },
};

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

function FactItem({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <li className="flex items-center gap-2.5 text-sm text-foreground">
      <span className="text-muted-foreground">{icon}</span>
      <span>{label}</span>
    </li>
  );
}

type PageProps = {
  params: Promise<{ id: string }>;
};

export default function AdminListingPreviewPage({ params }: PageProps) {
  return (
    <Suspense fallback={<PreviewSkeleton />}>
      <PreviewContent params={params} />
    </Suspense>
  );
}

function PreviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-16 animate-pulse rounded-xl bg-muted" />
      <div className="aspect-[2/1] animate-pulse rounded-2xl bg-muted" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="h-10 w-2/3 animate-pulse rounded-lg bg-muted" />
          <div className="h-48 animate-pulse rounded-2xl bg-muted" />
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-muted lg:col-span-4" />
      </div>
    </div>
  );
}

async function PreviewContent({ params }: { params: PageProps["params"] }) {
  const { id } = await params;
  // params was awaited above; mark dynamic IO before Prisma reads.
  await io();
  if (!isUuid(id)) return <ListingNotFound />;

  const [listing, catalogue] = await Promise.all([
    getAdminListing(id),
    getAmenityCatalogue(),
  ]);
  if (!listing) return <ListingNotFound />;

  const galleryImages = listing.images.map((image, index) => ({
    id: image.id,
    url: image.url,
    alt: image.alt || `${listing.title} - photo ${index + 1}`,
  }));

  const catalogueKeys = new Set(catalogue.map((item) => item.key));
  const selectedKeys = new Set(listing.amenities);
  const listingAmenities: ListingAmenityDto[] = catalogue
    .filter((item) => selectedKeys.has(item.key))
    .map((item) => ({
      key: item.key,
      label: item.label,
      icon: item.icon,
      category: item.category,
    }));
  for (const key of listing.amenities) {
    if (!catalogueKeys.has(key)) {
      listingAmenities.push({
        key,
        label: key.replace(/_/g, " "),
        icon: "sparkles",
        category: "essentials",
      });
    }
  }

  const host = {
    name: listing.managerName ?? "RoHouse team",
    avatarUrl: null,
    role: listing.managerName ? "MANAGER" : "ADMIN",
  };
  const place =
    [listing.neighborhood, listing.city, listing.region].filter(Boolean).join(", ") ||
    listing.city;
  const policy = CANCELLATION_POLICIES[listing.cancellationPolicy];
  const isPublished = listing.status === "PUBLISHED";

  return (
    <div>
      <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Eye className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div>
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
              Preview mode
              <StatusBadge status={listing.status} />
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {isPublished
                ? "This is the live guest view. Edits saved in the editor appear on the public site immediately."
                : "Only admins can see this page. Publish the listing to make it visible to guests."}
            </p>
          </div>
        </div>
        <PreviewActions
          listingId={listing.id}
          status={listing.status}
          slug={listing.slug}
        />
      </div>

      <article className="mt-5">
        <ListingGallery images={galleryImages} title={listing.title} />

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col gap-8 lg:col-span-8">
            <header>
              <p className="text-xs font-medium text-muted-foreground">
                {PROPERTY_TYPE_LABELS[listing.propertyType] ?? "Stay"} in {listing.city}
              </p>
              <h1 className="mt-1 font-display text-3xl leading-tight tracking-tight break-words text-foreground md:text-4xl">
                {listing.title}
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-4 text-primary" aria-hidden />
                  {place}
                </span>
                {listing.rating !== null ? (
                  <span className="inline-flex items-center gap-1">
                    <Star className="size-4 fill-primary text-primary" aria-hidden />
                    {listing.rating.toFixed(1)} · {listing.reviewCount}{" "}
                    {listing.reviewCount === 1 ? "review" : "reviews"}
                  </span>
                ) : (
                  <span>New listing - no reviews yet</span>
                )}
              </p>
            </header>

            <HostCard host={host} />

            <ul className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-4">
              <FactItem
                icon={<Users className="size-5" aria-hidden />}
                label={`Up to ${listing.maxGuests} ${listing.maxGuests === 1 ? "guest" : "guests"}`}
              />
              <FactItem
                icon={<BedDouble className="size-5" aria-hidden />}
                label={`${listing.bedrooms} ${listing.bedrooms === 1 ? "bedroom" : "bedrooms"}`}
              />
              <FactItem
                icon={<BedDouble className="size-5" aria-hidden />}
                label={`${listing.beds} ${listing.beds === 1 ? "bed" : "beds"}`}
              />
              <FactItem
                icon={<Bath className="size-5" aria-hidden />}
                label={`${formatBathrooms(listing.bathrooms)} ${listing.bathrooms === 1 ? "bath" : "baths"}`}
              />
            </ul>

            <section>
              <h2 className="text-xl font-semibold text-foreground">About this stay</h2>
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                {listing.description.trim() ||
                  "No description has been written yet. Add one in the editor so guests know what makes this stay special."}
              </p>
            </section>

            {listingAmenities.length > 0 ? (
              <AmenityGrid amenities={listingAmenities} />
            ) : (
              <section>
                <h2 className="text-xl font-semibold text-foreground">
                  What this place offers
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  No amenities selected yet. Add at least 3 before publishing.
                </p>
              </section>
            )}

            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold text-foreground">
                House rules & cancellation
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-2.5 text-sm">
                  <p className="flex items-center gap-2 text-foreground">
                    <Clock className="size-4 text-muted-foreground" aria-hidden />
                    Check-in from{" "}
                    <span className="font-medium">
                      {formatTimeLabel(listing.checkInTime)}
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-foreground">
                    <Clock className="size-4 text-muted-foreground" aria-hidden />
                    Check-out before{" "}
                    <span className="font-medium">
                      {formatTimeLabel(listing.checkOutTime)}
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-foreground">
                    <CalendarDays
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    {listing.minNights === listing.maxNights
                      ? `${listing.minNights} ${listing.minNights === 1 ? "night" : "nights"} stay`
                      : `${listing.minNights}-${listing.maxNights} nights`}
                  </p>
                  <p className="flex items-center gap-2 text-foreground">
                    <CalendarDays
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    {listing.advanceNoticeDays === 0
                      ? "Same-day booking allowed"
                      : `${listing.advanceNoticeDays} ${listing.advanceNoticeDays === 1 ? "day" : "days"} advance notice`}
                  </p>
                  <p className="flex items-center gap-2 text-foreground">
                    {listing.instantBook ? (
                      <>
                        <Zap className="size-4 text-primary" aria-hidden />
                        Instant book is on - no host approval needed
                      </>
                    ) : (
                      <>
                        <ShieldCheck
                          className="size-4 text-muted-foreground"
                          aria-hidden
                        />
                        Bookings need host approval
                      </>
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/40 p-4">
                  <p className="text-sm font-semibold text-foreground">
                    {policy.label} cancellation policy
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {policy.summary}
                  </p>
                </div>
              </div>
            </section>
          </div>

          <aside aria-label="Stay pricing" className="lg:col-span-4">
            <div className="sticky top-6 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <p className="text-2xl font-semibold text-foreground">
                {formatINR(listing.basePricePaise)}
                <span className="text-sm font-normal text-muted-foreground">
                  {" "}
                  / night
                </span>
              </p>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted-foreground">Base rate</dt>
                  <dd className="font-medium text-foreground">
                    {formatINR(listing.basePricePaise)} per night
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted-foreground">Extra guests</dt>
                  <dd className="text-right font-medium text-foreground">
                    {listing.extraGuestFeePaise > 0
                      ? `${formatINR(listing.extraGuestFeePaise)} / night beyond ${listing.includedGuests} guests`
                      : `Included up to ${listing.includedGuests} guests`}
                  </dd>
                </div>
                {listing.cleaningFeePaise > 0 ? (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">Cleaning fee</dt>
                    <dd className="font-medium text-foreground">
                      {formatINR(listing.cleaningFeePaise)}
                    </dd>
                  </div>
                ) : null}
                {listing.weeklyDiscountPct > 0 ? (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">Weekly discount</dt>
                    <dd className="font-medium text-foreground">
                      {listing.weeklyDiscountPct}% off 7+ nights
                    </dd>
                  </div>
                ) : null}
                {listing.monthlyDiscountPct > 0 ? (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-muted-foreground">Monthly discount</dt>
                    <dd className="font-medium text-foreground">
                      {listing.monthlyDiscountPct}% off 28+ nights
                    </dd>
                  </div>
                ) : null}
              </dl>

              <p className="mt-4 rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                This is an admin preview. The booking widget, availability calendar and
                live checkout appear on the public listing page once published.
              </p>

              {listing.overrides.length > 0 ? (
                <div className="mt-4 border-t border-border pt-4">
                  <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Seasonal rates
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {listing.overrides.map((override) => (
                      <li
                        key={override.id}
                        className="flex items-start justify-between gap-3"
                      >
                        <span className="text-muted-foreground">
                          {formatDateIST(override.startDate)} –{" "}
                          {formatDateIST(override.endDate)}
                        </span>
                        <span className="text-right font-medium text-foreground">
                          {formatINR(override.nightlyPricePaise)}
                          {override.minNights
                            ? ` · min ${override.minNights} ${override.minNights === 1 ? "night" : "nights"}`
                            : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      </article>
    </div>
  );
}
