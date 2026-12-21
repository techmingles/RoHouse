import Image from "next/image";
import Link from "next/link";
import { Bath, BedDouble, Star, Users } from "lucide-react";
import type { ListingCard as ListingCardData } from "@/lib/listings";
import { formatINR } from "@/lib/utils";
import { propertyTypeLabel } from "@/lib/listing-labels";
import { SaveButton } from "@/components/listing/save-button";
import { AmenityIcon } from "@/components/listing/amenity-icon";

/** Amenity display metadata keyed by amenity key (e.g. "wifi" → { label, icon }). */
export type ListingCardAmenityMeta = Record<string, { label: string; icon: string }>;

export type ListingCardProps = {
  listing: ListingCardData;
  priority?: boolean;
  /** Search context with dates: all-in stay total in paise + night count. */
  stay?: { nights: number; totalPaise: number } | null;
  /** Search context without dates: adds the "Add dates for total" hint. */
  promptDates?: boolean;
  /** Search context: render up to three top amenities with labels + icons. */
  amenityMeta?: ListingCardAmenityMeta;
};

function formatBathrooms(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function ListingCard({
  listing,
  priority = false,
  stay = null,
  promptDates = false,
  amenityMeta,
}: ListingCardProps) {
  const location = [listing.neighborhood, listing.city].filter(Boolean).join(", ");
  const typeLabel = propertyTypeLabel(listing.propertyType);
  const isSearch = Boolean(stay) || promptDates;
  const topAmenities =
    isSearch && amenityMeta
      ? listing.amenities.filter((key) => amenityMeta[key]).slice(0, 3)
      : [];
  const averageNightlyPaise =
    stay && stay.nights > 0 ? Math.round(stay.totalPaise / stay.nights) : null;

  return (
    <article className="group relative">
      <Link
        href={`/listings/${listing.slug}`}
        className="-m-2 block rounded-2xl p-2 transition-shadow duration-200 outline-none hover:shadow-[var(--shadow-card)] focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted">
          {listing.coverImage ? (
            <Image
              src={listing.coverImage.url}
              alt={listing.coverImage.alt}
              fill
              sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, (max-width: 1279px) 33vw, 25vw"
              priority={priority}
              className="object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
              No photo yet
            </div>
          )}
        </div>
        <div className="mt-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <span className="truncate">
                {location || listing.city} · {typeLabel}
              </span>
            </p>
            <h3 className="mt-0.5 truncate text-[15px] font-semibold text-foreground">
              {listing.title}
            </h3>
            {isSearch ? (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <BedDouble className="size-3.5" aria-hidden />
                  {listing.beds} {listing.beds === 1 ? "bed" : "beds"}
                </span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <Bath className="size-3.5" aria-hidden />
                  {formatBathrooms(listing.bathrooms)}{" "}
                  {listing.bathrooms === 1 ? "bath" : "baths"}
                </span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3.5" aria-hidden />
                  {listing.maxGuests} guests
                </span>
              </p>
            ) : (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3.5" aria-hidden />
                  {listing.maxGuests} guests
                </span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <BedDouble className="size-3.5" aria-hidden />
                  {listing.bedrooms} {listing.bedrooms === 1 ? "bedroom" : "bedrooms"}
                </span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <Bath className="size-3.5" aria-hidden />
                  {formatBathrooms(listing.bathrooms)}{" "}
                  {listing.bathrooms === 1 ? "bath" : "baths"}
                </span>
              </p>
            )}
          </div>
          {listing.rating !== null && (
            <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-foreground">
              <Star className="size-3.5 fill-primary text-primary" aria-hidden />
              {listing.rating.toFixed(1)}
              <span className="font-normal text-muted-foreground">
                ({listing.reviewCount})
              </span>
            </span>
          )}
        </div>

        {topAmenities.length > 0 && amenityMeta && (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Top amenities">
            {topAmenities.map((key) => {
              const meta = amenityMeta[key];
              if (!meta) return null;
              return (
                <li
                  key={key}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                >
                  <AmenityIcon icon={meta.icon} className="size-3.5" />
                  {meta.label}
                </li>
              );
            })}
          </ul>
        )}

        {stay ? (
          <div className="mt-2">
            <p className="text-[15px] text-foreground">
              <span className="font-semibold tabular-nums">
                {formatINR(stay.totalPaise)}
              </span>{" "}
              <span className="text-muted-foreground">
                total for {stay.nights} {stay.nights === 1 ? "night" : "nights"}
              </span>
            </p>
            {averageNightlyPaise !== null && (
              <p className="text-xs text-muted-foreground">
                <span className="tabular-nums">{formatINR(averageNightlyPaise)}</span> /
                night avg · incl. fees &amp; taxes
              </p>
            )}
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-[15px] text-foreground">
              <span className="font-semibold tabular-nums">
                {formatINR(listing.basePricePaise)}
              </span>{" "}
              <span className="text-muted-foreground">/ night</span>
            </p>
            {promptDates && (
              <p className="text-xs text-muted-foreground">Add dates for total</p>
            )}
          </div>
        )}
      </Link>
      <SaveButton title={listing.title} />
    </article>
  );
}
