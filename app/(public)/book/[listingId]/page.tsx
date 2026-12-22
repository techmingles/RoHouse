import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { CheckoutClient } from "@/components/booking/checkout-client";
import { getCheckoutListing } from "@/lib/booking-service";
import { clampGuests } from "@/lib/guests";
import { isValidIsoDate, nightsBetween } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Secure checkout",
  description: "Complete your RoHouse booking securely with UPI, cards or netbanking.",
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ listingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseCount(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export default function CheckoutPage({ params, searchParams }: PageProps) {
  return (
    <Suspense fallback={<CheckoutSkeleton />}>
      <CheckoutContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CheckoutContent({ params, searchParams }: PageProps) {
  const [{ listingId }, query] = await Promise.all([params, searchParams]);
  // Request data is awaited above; mark dynamic IO before Prisma/time calls.
  await io();

  const listing = await getCheckoutListing(listingId);
  if (!listing) notFound();

  const checkIn = first(query.checkIn);
  const checkOut = first(query.checkOut);
  const hasValidRange = Boolean(
    checkIn &&
    checkOut &&
    isValidIsoDate(checkIn) &&
    isValidIsoDate(checkOut) &&
    nightsBetween(checkIn, checkOut) > 0,
  );
  if (!hasValidRange || !checkIn || !checkOut) {
    redirect(`/listings/${listing.slug}#availability`);
  }

  const guests = clampGuests(
    {
      adults: parseCount(first(query.adults), Math.min(2, listing.maxGuests)),
      children: parseCount(first(query.children), 0),
      infants: parseCount(first(query.infants), 0),
    },
    listing.maxGuests,
  );

  return <CheckoutClient listing={listing} initial={{ checkIn, checkOut, guests }} />;
}

function CheckoutSkeleton() {
  return (
    <div
      className="container-page animate-pulse py-10"
      role="status"
      aria-label="Loading checkout"
    >
      <div className="h-4 w-36 rounded bg-muted" />
      <div className="mt-3 h-9 w-64 rounded bg-muted" />
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <div className="h-40 rounded-2xl bg-muted" />
          <div className="h-96 rounded-2xl bg-muted" />
        </div>
        <div className="lg:col-span-5">
          <div className="h-80 rounded-2xl bg-muted" />
        </div>
      </div>
    </div>
  );
}
