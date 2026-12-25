import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  IndianRupee,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";
import { SearchBar } from "@/components/search/search-bar";
import { ListingGrid } from "@/components/listing/listing-grid";
import { ListingGridSkeleton } from "@/components/listing/listing-card-skeleton";
import { getDestinationTiles, getFeaturedListings } from "@/lib/listings";

export const metadata: Metadata = pageMetadata({
  title: `${APP_NAME} — ${APP_TAGLINE}`,
  description:
    "Verified short-term rental apartments, villas and stays across India. Transparent pricing in ₹, live availability, UPI-friendly checkout.",
  path: "/",
  absoluteTitle: true,
});

const HERO_IMAGE =
  "https://images.pexels.com/photos/1571460/pexels-photo-1571460.jpeg?auto=compress&cs=tinysrgb&w=2000";

const TRUST_ITEMS = [
  {
    icon: ShieldCheck,
    title: "Verified homes",
    body: "Every stay is checked before it goes live on RoHouse.",
  },
  {
    icon: IndianRupee,
    title: "Honest ₹ pricing",
    body: "Nightly rate, cleaning and fees shown up front — no surprises at checkout.",
  },
  {
    icon: CalendarCheck,
    title: "Live availability",
    body: "Booked and blocked dates never show as free. No double bookings, ever.",
  },
  {
    icon: Smartphone,
    title: "UPI-friendly checkout",
    body: "Pay with UPI, cards or netbanking through Razorpay. Confirmed instantly.",
  },
];

const HOW_IT_WORKS = [
  {
    title: "Find a stay",
    body: "Search by city, dates and guests. Compare totals in ₹ with all fees included.",
  },
  {
    title: "Reserve & pay",
    body: "Hold your dates and pay securely with UPI or card through Razorpay.",
  },
  {
    title: "Check in",
    body: "Get instant confirmation, directions and check-in details in IST.",
  },
];

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <Suspense fallback={<FeaturedSectionSkeleton />}>
        <FeaturedSection />
      </Suspense>
      <Suspense fallback={<DestinationsSectionSkeleton />}>
        <DestinationsSection />
      </Suspense>
      <TrustSection />
      <HowItWorksSection />
    </>
  );
}

function HeroSection() {
  return (
    <section className="relative isolate flex min-h-[560px] flex-col justify-center overflow-hidden md:min-h-[640px]">
      <Image
        src={HERO_IMAGE}
        alt=""
        fill
        priority
        sizes="100vw"
        className="-z-20 object-cover"
      />
      <div
        className="absolute inset-0 -z-10 bg-gradient-to-b from-black/55 via-black/35 to-black/60"
        aria-hidden
      />
      <div className="container-page py-28 text-center md:py-32">
        <div className="mx-auto max-w-3xl">
          <h1 className="font-display text-4xl leading-[1.05] tracking-tight text-white sm:text-5xl md:text-6xl">
            {APP_TAGLINE}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-white/90 md:text-lg">
            Verified apartments, transparent pricing, instant availability.
          </p>
          <SearchBar />
        </div>
      </div>
    </section>
  );
}

async function FeaturedSection() {
  const listings = await getFeaturedListings();
  if (listings.length === 0) {
    return (
      <section
        className="container-page py-14 md:py-20"
        aria-labelledby="featured-heading"
      >
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">
          Handpicked for you
        </p>
        <h2 id="featured-heading" className="mt-1 text-2xl font-semibold md:text-3xl">
          Featured stays
        </h2>
        <div className="mt-8 rounded-2xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center">
          <p className="text-base font-medium text-foreground">
            New verified stays are on the way.
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            We&apos;re adding handpicked homes in Goa, Mumbai, Jaipur and Manali. Browse
            all stays or check back soon.
          </p>
          <Link
            href="/search"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
          >
            Browse stays
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      className="container-page py-14 md:py-20"
      aria-labelledby="featured-heading"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">
            Handpicked for you
          </p>
          <h2 id="featured-heading" className="mt-1 text-2xl font-semibold md:text-3xl">
            Featured stays
          </h2>
        </div>
        <Link
          href="/search"
          className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover"
        >
          View all
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <div className="mt-8">
        <ListingGrid listings={listings} priorityCount={4} />
      </div>
    </section>
  );
}

function FeaturedSectionSkeleton() {
  return (
    <section className="container-page py-14 md:py-20" aria-hidden>
      <div className="h-8 w-52 animate-pulse rounded bg-muted" />
      <div className="mt-8">
        <ListingGridSkeleton count={4} />
      </div>
    </section>
  );
}

async function DestinationsSection() {
  const tiles = await getDestinationTiles();
  if (tiles.length === 0) return null;

  return (
    <section
      className="bg-muted/50 py-14 md:py-20"
      aria-labelledby="destinations-heading"
    >
      <div className="container-page">
        <h2 id="destinations-heading" className="text-2xl font-semibold md:text-3xl">
          Browse by destination
        </h2>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground md:text-base">
          Four cities to start — sun, sea, heritage and mountain air.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((tile) => (
            <Link
              key={tile.name}
              href={`/search?destination=${encodeURIComponent(tile.name)}`}
              className="group relative flex h-64 flex-col justify-end overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {tile.coverImage ? (
                <Image
                  src={tile.coverImage.url}
                  alt=""
                  fill
                  sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 25vw"
                  className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              ) : (
                <div className="absolute inset-0 bg-muted" aria-hidden />
              )}
              <div
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
                aria-hidden
              />
              <div className="relative z-10 p-4 text-white">
                <p className="text-xs font-medium tracking-wide text-white/80 uppercase">
                  {tile.region}
                </p>
                <h3 className="mt-0.5 text-xl font-semibold">{tile.name}</h3>
                <p className="mt-1 text-sm text-white/85">{tile.blurb}</p>
                <p className="mt-2 text-xs font-medium text-white">
                  {tile.count} {tile.count === 1 ? "stay" : "stays"}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function DestinationsSectionSkeleton() {
  return (
    <section className="bg-muted/50 py-14 md:py-20" aria-hidden>
      <div className="container-page">
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-64 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      </div>
    </section>
  );
}

function TrustSection() {
  return (
    <section className="container-page py-14 md:py-20" aria-labelledby="trust-heading">
      <h2 id="trust-heading" className="sr-only">
        Why book with RoHouse
      </h2>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {TRUST_ITEMS.map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Icon className="size-5" aria-hidden />
            </span>
            <div>
              <h3 className="text-base font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {body}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function HowItWorksSection() {
  return (
    <section
      className="border-t border-border bg-muted/40 py-14 md:py-20"
      aria-labelledby="how-heading"
    >
      <div className="container-page">
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">
          Simple from search to check-in
        </p>
        <h2 id="how-heading" className="mt-1 text-2xl font-semibold md:text-3xl">
          How it works
        </h2>
        <ol className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <li key={step.title} className="relative">
              <span className="flex size-9 items-center justify-center rounded-full bg-primary font-display text-lg text-primary-foreground">
                {index + 1}
              </span>
              <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
