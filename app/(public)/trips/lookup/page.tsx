import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { TripsLookupClient } from "@/components/booking/trips-lookup-client";

export const metadata: Metadata = {
  title: "Find your booking",
  description:
    "Look up a RoHouse booking with your reference and email to see trip details, complete payment, or cancel.",
  robots: { index: false, follow: false },
};

export default function TripsLookupPage() {
  return (
    <div className="bg-muted/30">
      <div className="container-page max-w-2xl py-8 md:py-12">
        <header className="mb-6 text-center">
          <p className="flex items-center justify-center gap-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
            <ShieldCheck className="size-3.5" aria-hidden />
            Guest trips
          </p>
          <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight md:text-4xl">
            Find your booking
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
            Enter your booking reference and the email you booked with to view your
            stay, complete a pending payment, download your calendar invite, or cancel.
          </p>
        </header>

        <TripsLookupClient />

        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <Link
            href="/search"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Browse stays
          </Link>
          <Link href="/" className="hover:text-foreground hover:underline">
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
