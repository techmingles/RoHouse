import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { Suspense, type ReactNode } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { BookingActions } from "@/components/booking/booking-actions";
import {
  getBookingConfirmation,
  type BookingConfirmationData,
} from "@/lib/booking-service";
import type { BookingStatusDto, PaymentStatusDto } from "@/lib/booking-types";
import { formatGuestsLabel } from "@/lib/guests";
import {
  formatDateIST,
  formatDateRangeIST,
  formatINR,
  formatTimeLabel,
} from "@/lib/utils";

export const metadata: Metadata = {
  title: "Your booking",
  description:
    "Review your RoHouse booking, add it to your calendar, or manage payment and cancellation.",
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ reference: string }>;
};

const STATUS_LABEL: Record<BookingStatusDto, string> = {
  PENDING: "Pending payment",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
};

const STATUS_CLASS: Record<BookingStatusDto, string> = {
  PENDING: "border-warning/40 bg-warning/10 text-warning",
  CONFIRMED: "border-success/40 bg-success/10 text-success",
  CANCELLED: "border-destructive/40 bg-destructive/5 text-destructive",
  COMPLETED: "border-border bg-muted text-muted-foreground",
};

const PAYMENT_LABEL: Record<PaymentStatusDto, string> = {
  UNPAID: "Payment pending",
  PAID: "Paid",
  REFUNDED: "Refunded",
  PARTIALLY_REFUNDED: "Partially refunded",
  FAILED: "Payment failed",
};

const PAYMENT_CLASS: Record<PaymentStatusDto, string> = {
  UNPAID: "border-border bg-card text-muted-foreground",
  PAID: "border-success/40 bg-success/10 text-success",
  REFUNDED: "border-border bg-muted text-foreground",
  PARTIALLY_REFUNDED: "border-warning/40 bg-warning/10 text-warning",
  FAILED: "border-destructive/40 bg-destructive/10 text-destructive",
};

export default function BookingConfirmationPage({ params }: PageProps) {
  return (
    <Suspense fallback={<ConfirmationSkeleton />}>
      <ConfirmationContent params={params} />
    </Suspense>
  );
}

async function ConfirmationContent({ params }: PageProps) {
  const { reference } = await params;
  // Request data is awaited above; mark dynamic IO before DB/time reads.
  await io();

  const booking = await getBookingConfirmation(decodeURIComponent(reference));
  if (!booking) notFound();

  const hero = heroCopy(booking);
  const HeroIcon = hero.icon;
  const { dates, listing, price, guests, policy } = booking;
  const nightlySumPaise = price.nightlyTotalPaise + price.discountPaise;
  const avgNightlyPaise = dates.nights > 0 ? nightlySumPaise / dates.nights : 0;
  const uniformNightly = Number.isInteger(avgNightlyPaise);
  const place = [listing.neighborhood, listing.city].filter(Boolean).join(", ");

  return (
    <div className="bg-muted/30">
      <div className="container-page max-w-3xl py-8 md:py-12">
        <article
          className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-card)]"
          data-testid="booking-confirmation"
          data-booking-status={booking.status}
        >
          {/* Status hero */}
          <header
            className={`border-b border-border px-6 py-8 text-center md:px-10 ${hero.tint}`}
          >
            <span
              className={`mx-auto flex size-14 items-center justify-center rounded-full ${hero.iconWrap}`}
            >
              <HeroIcon className="size-7" aria-hidden />
            </span>
            <p className="mt-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {hero.eyebrow}
            </p>
            <h1 className="mt-1 font-display text-3xl leading-tight tracking-tight md:text-4xl">
              {hero.title}
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              {hero.subtitle}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_CLASS[booking.status]}`}
                data-testid="booking-status"
              >
                {STATUS_LABEL[booking.status]}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${PAYMENT_CLASS[booking.paymentStatus]}`}
              >
                {PAYMENT_LABEL[booking.paymentStatus]}
              </span>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              Booking reference{" "}
              <span
                className="font-mono text-sm font-semibold tracking-wider text-foreground"
                data-testid="booking-reference"
              >
                {booking.reference}
              </span>
            </p>
          </header>

          <div className="flex flex-col gap-6 px-6 py-7 md:px-10 md:py-8">
            {/* Listing */}
            <section aria-labelledby="stay-heading" className="flex gap-4">
              <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-muted sm:size-28">
                {listing.cover ? (
                  <Image
                    src={listing.cover.url}
                    alt={listing.cover.alt}
                    fill
                    sizes="112px"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                    No photo
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                  Your stay
                </p>
                <h2
                  id="stay-heading"
                  className="mt-1 text-lg leading-snug font-semibold"
                >
                  <Link
                    href={`/listings/${listing.slug}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {listing.title}
                  </Link>
                </h2>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden />
                  {place}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Guest:{" "}
                  <span className="font-medium text-foreground">
                    {booking.guestName}
                  </span>
                </p>
              </div>
            </section>

            {/* Dates & guests */}
            <section
              aria-labelledby="trip-details-heading"
              className="rounded-2xl border border-border bg-muted/30 p-4 sm:p-5"
            >
              <h2 id="trip-details-heading" className="sr-only">
                Trip details
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <DetailCell
                  icon={<CalendarDays className="size-4" aria-hidden />}
                  label="Check-in"
                  value={formatDateIST(dates.checkIn, "long")}
                  hint={`After ${formatTimeLabel(listing.checkInTime)} IST`}
                />
                <DetailCell
                  icon={<CalendarDays className="size-4" aria-hidden />}
                  label="Check-out"
                  value={formatDateIST(dates.checkOut, "long")}
                  hint={`Before ${formatTimeLabel(listing.checkOutTime)} IST · ${dates.nights} ${
                    dates.nights === 1 ? "night" : "nights"
                  }`}
                />
                <DetailCell
                  icon={<Users className="size-4" aria-hidden />}
                  label="Guests"
                  value={formatGuestsLabel(guests)}
                  hint={formatDateRangeIST(dates.checkIn, dates.checkOut)}
                />
              </div>

              {booking.status === "CONFIRMED" && listing.address ? (
                <div
                  className="mt-4 flex items-start gap-2.5 border-t border-border pt-4"
                  data-testid="booking-address"
                >
                  <MapPin className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Exact address
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-foreground">
                      {listing.address}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {place}, India · Check-in after{" "}
                      {formatTimeLabel(listing.checkInTime)} IST
                    </p>
                  </div>
                </div>
              ) : booking.status === "PENDING" ? (
                <p className="mt-4 flex items-start gap-2 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
                  <ShieldCheck
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden
                  />
                  The exact address and host contact details are shared as soon as your
                  payment is confirmed.
                </p>
              ) : null}
            </section>

            {/* Price breakdown */}
            <section
              aria-labelledby="price-heading"
              className="rounded-2xl border border-border p-4 sm:p-5"
            >
              <h2
                id="price-heading"
                className="flex items-center gap-2 text-base font-semibold"
              >
                <CreditCard className="size-4 text-primary" aria-hidden />
                Price breakdown
              </h2>
              <div className="mt-4 flex flex-col gap-2.5 text-sm">
                <PriceRow
                  label={
                    uniformNightly
                      ? `${formatINR(avgNightlyPaise)} × ${dates.nights} ${dates.nights === 1 ? "night" : "nights"}`
                      : `Nightly rate × ${dates.nights} ${dates.nights === 1 ? "night" : "nights"}`
                  }
                  value={formatINR(nightlySumPaise)}
                />
                {price.discountPaise > 0 && (
                  <PriceRow
                    label="Long-stay discount"
                    value={`−${formatINR(price.discountPaise)}`}
                  />
                )}
                {price.extraGuestFeePaise > 0 && (
                  <PriceRow
                    label="Extra guest fee"
                    value={formatINR(price.extraGuestFeePaise)}
                  />
                )}
                {price.cleaningFeePaise > 0 && (
                  <PriceRow
                    label="Cleaning fee"
                    value={formatINR(price.cleaningFeePaise)}
                  />
                )}
                <PriceRow
                  label="Service fee"
                  value={formatINR(price.serviceFeePaise)}
                />
                {price.taxPaise > 0 && (
                  <PriceRow label="Tax" value={formatINR(price.taxPaise)} />
                )}
                <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-3 text-base font-semibold">
                  <span>Total</span>
                  <span className="tabular-nums" data-testid="booking-total">
                    {price.totalFormatted}
                  </span>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                All amounts in Indian Rupees (INR), inclusive of applicable fees and
                taxes.
              </p>
            </section>

            {/* Cancellation policy */}
            <section className="rounded-2xl border border-border bg-muted/30 p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-foreground">
                {policy.label} cancellation policy
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {policy.summary}
              </p>
            </section>

            {/* Actions (client) */}
            <BookingActions
              booking={{
                reference: booking.reference,
                status: booking.status,
                cancellation: booking.cancellation,
                paymentOpen: booking.paymentOpen,
                payment: booking.payment,
                expiresAt: booking.expiresAt,
              }}
              listingTitle={listing.title}
            />

            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5 shrink-0 text-success" aria-hidden />
              Keep your reference handy — you&apos;ll need it with your booking email to
              look up this stay.
            </p>
          </div>
        </article>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <Link
            href={`/listings/${listing.slug}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            View stay
          </Link>
          <Link
            href="/trips/lookup"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Look up another booking
          </Link>
          <Link href="/search" className="hover:text-foreground hover:underline">
            Browse stays
          </Link>
        </div>
      </div>
    </div>
  );
}

function heroCopy(booking: BookingConfirmationData): {
  eyebrow: string;
  title: string;
  subtitle: string;
  icon: typeof CheckCircle2;
  tint: string;
  iconWrap: string;
} {
  const city = booking.listing.city;
  switch (booking.status) {
    case "CONFIRMED":
      return {
        eyebrow: "Booking confirmed",
        title: `You're going to ${city}!`,
        subtitle:
          "Your stay is booked and paid. We've emailed your confirmation — your host is looking forward to hosting you.",
        icon: CheckCircle2,
        tint: "bg-success/[0.06]",
        iconWrap: "bg-success/15 text-success",
      };
    case "PENDING":
      return booking.paymentOpen
        ? {
            eyebrow: "Awaiting payment",
            title: "Almost there — complete payment",
            subtitle:
              "Your dates are held for a short time. Complete payment before the hold expires to confirm your booking.",
            icon: Clock,
            tint: "bg-warning/[0.07]",
            iconWrap: "bg-warning/15 text-warning",
          }
        : {
            eyebrow: "Awaiting payment",
            title: "This payment window has expired",
            subtitle:
              "The hold on these dates has ended and they've been released. Make a new booking to try again.",
            icon: Clock,
            tint: "bg-muted/50",
            iconWrap: "bg-muted text-muted-foreground",
          };
    case "CANCELLED":
      return {
        eyebrow: "Booking cancelled",
        title: "This booking was cancelled",
        subtitle:
          booking.paymentStatus === "REFUNDED"
            ? "Your refund has been processed to your original payment method."
            : "The dates have been released. Refunds, where due, are processed to the original payment method.",
        icon: XCircle,
        tint: "bg-destructive/[0.04]",
        iconWrap: "bg-destructive/10 text-destructive",
      };
    case "COMPLETED":
      return {
        eyebrow: "Stay completed",
        title: "We hope you enjoyed your stay",
        subtitle:
          "Thanks for choosing RoHouse. We'd love to host you again on your next trip.",
        icon: CheckCircle2,
        tint: "bg-muted/50",
        iconWrap: "bg-muted text-muted-foreground",
      };
  }
}

function DetailCell({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        <span className="text-primary">{icon}</span>
        {label}
      </p>
      <p className="text-sm font-medium text-foreground">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function PriceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="shrink-0 text-foreground tabular-nums">{value}</span>
    </div>
  );
}

function ConfirmationSkeleton() {
  return (
    <div
      className="container-page max-w-3xl animate-pulse py-10"
      role="status"
      aria-label="Loading your booking"
    >
      <div className="overflow-hidden rounded-3xl border border-border bg-card">
        <div className="flex flex-col items-center gap-3 border-b border-border px-6 py-10">
          <div className="size-14 rounded-full bg-muted" />
          <div className="h-4 w-28 rounded bg-muted" />
          <div className="h-9 w-64 max-w-full rounded bg-muted" />
          <div className="h-4 w-72 max-w-full rounded bg-muted" />
        </div>
        <div className="flex flex-col gap-5 p-6 md:p-10">
          <div className="flex gap-4">
            <div className="size-24 rounded-2xl bg-muted sm:size-28" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-3 w-20 rounded bg-muted" />
              <div className="h-5 w-2/3 rounded bg-muted" />
              <div className="h-4 w-40 rounded bg-muted" />
            </div>
          </div>
          <div className="h-32 rounded-2xl bg-muted" />
          <div className="h-48 rounded-2xl bg-muted" />
        </div>
      </div>
    </div>
  );
}
