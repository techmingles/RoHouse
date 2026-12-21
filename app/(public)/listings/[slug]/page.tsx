import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import {
  Bath,
  BedDouble,
  CalendarDays,
  Clock,
  MapPin,
  ShieldCheck,
  Star,
  Users,
  Zap,
} from "lucide-react";
import { BookingProvider } from "@/components/booking/booking-context";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";
import { PricePanel } from "@/components/booking/price-panel";
import { MobileReserveBar } from "@/components/booking/mobile-reserve-bar";
import { AmenityGrid } from "@/components/listing/amenity-grid";
import { HostCard } from "@/components/listing/host-card";
import { ListingActions } from "@/components/listing/listing-actions";
import { ListingGallery } from "@/components/listing/listing-gallery";
import { ListingGrid } from "@/components/listing/listing-grid";
import { CANCELLATION_POLICIES } from "@/lib/constants";
import {
  getPublishedListing,
  getPublishedSlugs,
  getSimilarListings,
  type ListingDetail,
} from "@/lib/listing-detail";
import { absoluteUrl } from "@/lib/site";
import { formatINR, formatTimeLabel } from "@/lib/utils";

type PageParams = { params: Promise<{ slug: string }> };

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  APARTMENT: "Entire apartment",
  STUDIO: "Entire studio",
  VILLA: "Entire villa",
  HOUSE: "Entire house",
  ROOM: "Private room",
  LOFT: "Entire loft",
};

function propertyTypeLabel(type: string): string {
  return PROPERTY_TYPE_LABELS[type] ?? "Stay";
}

function placeName(listing: Pick<ListingDetail, "neighborhood" | "city">): string {
  return [listing.neighborhood, listing.city].filter(Boolean).join(", ");
}

function formatBathrooms(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function buildJsonLd(listing: ListingDetail) {
  const url = absoluteUrl(`/listings/${listing.slug}`);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
          {
            "@type": "ListItem",
            position: 2,
            name: listing.city,
            item: absoluteUrl(
              `/search?destination=${encodeURIComponent(listing.city)}`,
            ),
          },
          { "@type": "ListItem", position: 3, name: listing.title, item: url },
        ],
      },
      {
        "@type": "VacationRental",
        name: listing.title,
        description: truncate(listing.description, 600),
        url,
        identifier: listing.id,
        ...(listing.images.length > 0
          ? { image: listing.images.slice(0, 8).map((image) => absoluteUrl(image.url)) }
          : {}),
        address: {
          "@type": "PostalAddress",
          addressLocality: listing.city,
          ...(listing.region ? { addressRegion: listing.region } : {}),
          addressCountry: listing.country,
        },
        containsPlace: {
          "@type": "Accommodation",
          occupancy: { "@type": "QuantitativeValue", value: listing.maxGuests },
          numberOfBedrooms: listing.bedrooms,
          numberOfBathroomsTotal: listing.bathrooms,
        },
        ...(listing.rating !== null && listing.reviewCount > 0
          ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: listing.rating,
                reviewCount: listing.reviewCount,
              },
            }
          : {}),
        offers: {
          "@type": "Offer",
          price: (listing.basePricePaise / 100).toFixed(0),
          priceCurrency: listing.currency,
          availability: "https://schema.org/InStock",
          url,
        },
      },
    ],
  };
}

export async function generateStaticParams() {
  const slugs = await getPublishedSlugs();
  return slugs.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getPublishedListing(slug).catch(() => null);
  if (!listing) {
    return {
      title: "Stay not found",
      robots: { index: false, follow: false },
    };
  }

  const place = placeName(listing);
  const title = `${listing.title} — ${place}`;
  const description = truncate(listing.description, 155);
  const path = `/listings/${listing.slug}`;

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      url: path,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default function ListingDetailPage({ params }: PageParams) {
  return (
    <Suspense fallback={<ListingDetailSkeleton />}>
      <ListingDetailContent params={params} />
    </Suspense>
  );
}

async function ListingDetailContent({ params }: PageParams) {
  const { slug } = await params;
  const listing = await getPublishedListing(slug);
  if (!listing) notFound();

  const similar = await getSimilarListings(listing.city, listing.id);
  const place = placeName(listing);
  const locationLabel = [listing.neighborhood, listing.city, listing.region]
    .filter(Boolean)
    .join(", ");
  const policy = CANCELLATION_POLICIES[listing.cancellationPolicy];
  const jsonLd = buildJsonLd(listing);
  const initialAdults = Math.min(2, listing.maxGuests);

  const rules: Array<{ label: string; value: string }> = [
    {
      label: "Check-in",
      value: `After ${formatTimeLabel(listing.checkInTime)} IST`,
    },
    {
      label: "Check-out",
      value: `Before ${formatTimeLabel(listing.checkOutTime)} IST`,
    },
    {
      label: "Stay length",
      value: `${listing.minNights}–${listing.maxNights} nights`,
    },
    ...(listing.advanceNoticeDays > 0
      ? [
          {
            label: "Advance notice",
            value: `${listing.advanceNoticeDays} ${listing.advanceNoticeDays === 1 ? "day" : "days"} before check-in`,
          },
        ]
      : []),
    {
      label: "Guests",
      value: `Up to ${listing.maxGuests} guests (infants not counted)`,
    },
  ];

  return (
    <div className="container-page pt-6 pb-28 lg:pb-20">
      <script
        type="application/ld+json"
        // JSON-LD must be raw text; escape `<` to prevent tag breakout.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <li>
            <Link href="/" className="hover:text-foreground hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link
              href={`/search?destination=${encodeURIComponent(listing.city)}`}
              className="hover:text-foreground hover:underline"
            >
              {listing.city}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page" className="max-w-[60vw] truncate text-foreground">
            {listing.title}
          </li>
        </ol>
      </nav>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">
            {propertyTypeLabel(listing.propertyType)} in {place}
          </p>
          <h1 className="mt-1 font-display text-3xl leading-[1.1] tracking-tight md:text-4xl">
            {listing.title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            {listing.rating !== null && (
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <Star className="size-4 fill-primary text-primary" aria-hidden />
                {listing.rating.toFixed(1)}
                <span className="font-normal text-muted-foreground">
                  ({listing.reviewCount}{" "}
                  {listing.reviewCount === 1 ? "review" : "reviews"})
                </span>
              </span>
            )}
            {listing.rating !== null && (
              <span className="text-border" aria-hidden>
                •
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <MapPin className="size-4 text-primary" aria-hidden />
              {locationLabel}
            </span>
            {listing.instantBook && (
              <>
                <span className="text-border" aria-hidden>
                  •
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                  <Zap className="size-3.5" aria-hidden />
                  Instant book
                </span>
              </>
            )}
            {listing.isFeatured && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                <ShieldCheck className="size-3.5 text-success" aria-hidden />
                Verified stay
              </span>
            )}
          </div>
        </div>
        <ListingActions title={listing.title} />
      </header>

      <div className="mt-6">
        <ListingGallery images={listing.images} title={listing.title} />
      </div>

      <BookingProvider initialAdults={initialAdults}>
        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col gap-10 lg:col-span-7 xl:col-span-8">
            <div className="flex flex-col gap-6">
              <HostCard host={listing.host} />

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
            </div>

            <section
              aria-labelledby="about-heading"
              className="border-t border-border pt-8"
            >
              <h2 id="about-heading" className="text-xl font-semibold">
                About this stay
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed whitespace-pre-line text-muted-foreground">
                {listing.description}
              </p>
            </section>

            <div className="border-t border-border pt-8">
              <AmenityGrid amenities={listing.amenities} />
            </div>

            <section
              id="availability"
              aria-labelledby="availability-heading"
              className="scroll-mt-24 border-t border-border pt-8"
            >
              <h2 id="availability-heading" className="text-xl font-semibold">
                Availability
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pick your check-in and check-out dates. Nightly rates are shown in ₹.
              </p>
              <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-card)] md:p-6">
                <AvailabilityCalendar listingId={listing.id} />
              </div>
            </section>

            <section
              aria-labelledby="location-heading"
              className="border-t border-border pt-8"
            >
              <h2 id="location-heading" className="text-xl font-semibold">
                Where you&apos;ll be
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="size-4 text-primary" aria-hidden />
                {locationLabel}
              </p>
              <div
                className="relative mt-4 flex h-56 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted"
                role="img"
                aria-label={`Map preview of ${place}`}
              >
                <div
                  className="absolute inset-0 opacity-60"
                  aria-hidden
                  style={{
                    backgroundImage:
                      "linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
                    backgroundSize: "44px 44px",
                  }}
                />
                <div
                  className="absolute inset-0"
                  aria-hidden
                  style={{
                    background:
                      "radial-gradient(circle at 50% 50%, transparent 0%, var(--muted) 85%)",
                  }}
                />
                <div className="relative flex max-w-xs flex-col items-center gap-1.5 px-4 text-center">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                    <MapPin className="size-5" aria-hidden />
                  </span>
                  <p className="mt-1 text-sm font-semibold text-foreground">{place}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Exact address and directions are shared after your booking is
                    confirmed.
                  </p>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="rules-heading"
              className="border-t border-border pt-8"
            >
              <h2 id="rules-heading" className="text-xl font-semibold">
                House rules &amp; cancellation
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
                {rules.map((rule) => (
                  <div
                    key={rule.label}
                    className="flex items-start justify-between gap-4 border-b border-border pb-3 text-sm"
                  >
                    <dt className="text-muted-foreground">{rule.label}</dt>
                    <dd className="text-right font-medium text-foreground">
                      {rule.value}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5 rounded-2xl border border-border bg-muted/40 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CalendarDays className="size-4 text-primary" aria-hidden />
                  {policy.label} cancellation policy
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {policy.summary}
                </p>
              </div>
              <p className="mt-4 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                <Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                All check-in and check-out times are in Indian Standard Time (IST).
              </p>
            </section>
          </div>

          <aside className="lg:col-span-5 xl:col-span-4">
            <div className="lg:sticky lg:top-24">
              <PricePanel
                listing={{
                  id: listing.id,
                  slug: listing.slug,
                  basePricePaise: listing.basePricePaise,
                  cleaningFeePaise: listing.cleaningFeePaise,
                  extraGuestFeePaise: listing.extraGuestFeePaise,
                  includedGuests: listing.includedGuests,
                  weeklyDiscountPct: listing.weeklyDiscountPct,
                  monthlyDiscountPct: listing.monthlyDiscountPct,
                  minNights: listing.minNights,
                  maxNights: listing.maxNights,
                  cancellationPolicy: listing.cancellationPolicy,
                  rating: listing.rating,
                  reviewCount: listing.reviewCount,
                  overrides: listing.overrides.map((override) => ({
                    startDate: override.startDate,
                    endDate: override.endDate,
                    nightlyPricePaise: override.nightlyPricePaise,
                  })),
                }}
              />
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Base rate {formatINR(listing.basePricePaise)} / night ·{" "}
                {listing.minNights}-night minimum
              </p>
            </div>
          </aside>
        </div>

        <MobileReserveBar
          listingId={listing.id}
          basePricePaise={listing.basePricePaise}
        />
      </BookingProvider>

      {similar.length > 0 && (
        <section
          aria-labelledby="similar-heading"
          className="mt-16 border-t border-border pt-10"
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                You might also like
              </p>
              <h2 id="similar-heading" className="mt-1 text-2xl font-semibold">
                More stays in {listing.city}
              </h2>
            </div>
            <Link
              href={`/search?destination=${encodeURIComponent(listing.city)}`}
              className="shrink-0 text-sm font-medium text-primary hover:text-primary-hover"
            >
              View all
            </Link>
          </div>
          <div className="mt-6">
            <ListingGrid listings={similar} priorityCount={0} />
          </div>
        </section>
      )}
    </div>
  );
}

function FactItem({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <li className="flex items-center gap-2.5 text-sm text-foreground">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
        {icon}
      </span>
      <span className="leading-snug">{label}</span>
    </li>
  );
}

function ListingDetailSkeleton() {
  return (
    <div
      className="container-page animate-pulse pt-6 pb-20"
      role="status"
      aria-label="Loading stay"
    >
      <div className="h-4 w-56 rounded bg-muted" />
      <div className="mt-6 h-5 w-40 rounded bg-muted" />
      <div className="mt-3 h-10 w-3/4 rounded bg-muted" />
      <div className="mt-3 h-4 w-64 rounded bg-muted" />
      <div className="mt-6 aspect-[4/3] w-full rounded-2xl bg-muted md:aspect-[2/1]" />
      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7 xl:col-span-8">
          <div className="h-16 w-64 rounded bg-muted" />
          <div className="h-24 rounded-2xl bg-muted" />
          <div className="h-4 w-full rounded bg-muted" />
          <div className="h-4 w-5/6 rounded bg-muted" />
          <div className="h-4 w-2/3 rounded bg-muted" />
          <div className="h-80 rounded-2xl bg-muted" />
        </div>
        <div className="lg:col-span-5 xl:col-span-4">
          <div className="h-[420px] rounded-2xl bg-muted" />
        </div>
      </div>
    </div>
  );
}
