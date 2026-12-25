"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  CreditCard,
  Loader2,
  MapPin,
  Search,
  Users,
} from "lucide-react";
import type {
  BookingLookupResponse,
  BookingStatusDto,
  PaymentStatusDto,
} from "@/lib/booking-types";
import { formatGuestsLabel } from "@/lib/guests";
import { formatDateIST, formatDateRangeIST, formatTimeLabel } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const REFERENCE_RE = /^RH-[A-Z0-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function TripsLookupClient() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    reference?: string;
    email?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BookingLookupResponse | null>(null);

  function validate(): { reference?: string; email?: string } {
    const errors: { reference?: string; email?: string } = {};
    const normalizedRef = reference.trim().toUpperCase();
    const trimmedEmail = email.trim();
    if (!normalizedRef) errors.reference = "Enter your booking reference.";
    else if (!REFERENCE_RE.test(normalizedRef)) {
      errors.reference = "References look like RH-AB12CD (6 letters or numbers).";
    }
    if (!trimmedEmail) errors.email = "Enter the email used for the booking.";
    else if (!EMAIL_RE.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setFormError(null);
    setResult(null);

    const errors = validate();
    setFieldErrors(errors);
    if (errors.reference || errors.email) {
      const first = errors.reference ? "lookup-reference" : "lookup-email";
      document.getElementById(first)?.focus();
      return;
    }

    const normalizedRef = reference.trim().toUpperCase();
    setLoading(true);
    try {
      const response = await fetch(
        `/api/bookings/${encodeURIComponent(normalizedRef)}?email=${encodeURIComponent(
          email.trim().toLowerCase(),
        )}`,
        { cache: "no-store" },
      );
      const body = (await response.json().catch(() => null)) as
        | (BookingLookupResponse & {
            error?: {
              code?: string;
              message?: string;
              details?: { fields?: Array<{ path: string; message: string }> };
            };
          })
        | null;
      if (response.ok && body?.reference) {
        setResult(body);
        setReference(normalizedRef);
      } else if (response.status === 404) {
        setFormError(
          body?.error?.message ??
            "We couldn't find a booking with that reference and email. Check both and try again.",
        );
      } else if (response.status === 422) {
        const nextErrors: { reference?: string; email?: string } = {};
        for (const field of body?.error?.details?.fields ?? []) {
          if (field.path === "reference") nextErrors.reference = field.message;
          if (field.path === "email") nextErrors.email = field.message;
        }
        if (nextErrors.reference || nextErrors.email) setFieldErrors(nextErrors);
        else
          setFormError(
            body?.error?.message ?? "Please check your booking reference and email.",
          );
      } else {
        setFormError(body?.error?.message ?? "Something went wrong. Please try again.");
      }
    } catch {
      setFormError(
        "We couldn't reach RoHouse just now. Check your connection and try again.",
      );
    }
    setLoading(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        noValidate
        onSubmit={handleSubmit}
        aria-label="Find your booking"
        className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] md:p-6"
      >
        {formError && (
          <div
            role="alert"
            data-testid="lookup-error"
            className="mb-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {formError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lookup-reference">Booking reference</Label>
            <Input
              id="lookup-reference"
              name="reference"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="RH-AB12CD"
              value={reference}
              onChange={(event) => {
                setReference(event.target.value.toUpperCase());
                if (fieldErrors.reference) {
                  setFieldErrors((previous) => ({ ...previous, reference: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.reference)}
              aria-describedby={
                fieldErrors.reference ? "lookup-reference-error" : undefined
              }
              className="h-10 font-mono tracking-wider"
            />
            {fieldErrors.reference && (
              <p id="lookup-reference-error" className="text-xs text-destructive">
                {fieldErrors.reference}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lookup-email">Email used for booking</Label>
            <Input
              id="lookup-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((previous) => ({ ...previous, email: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "lookup-email-error" : undefined}
              className="h-10"
            />
            {fieldErrors.email && (
              <p id="lookup-email-error" className="text-xs text-destructive">
                {fieldErrors.email}
              </p>
            )}
          </div>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="mt-5 h-11 w-full text-base sm:w-auto sm:px-6"
        >
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Looking up your booking…
            </>
          ) : (
            <>
              <Search className="size-4" aria-hidden />
              Find my booking
            </>
          )}
        </Button>
        <p className="mt-3 text-xs text-muted-foreground">
          Your reference is in your booking confirmation email, in the format{" "}
          <span className="font-mono">RH-XXXXXX</span>. For your privacy, we only show
          details when the email matches the booking.
        </p>
      </form>

      {result && <LookupResult booking={result} />}
    </div>
  );
}

function LookupResult({ booking }: { booking: BookingLookupResponse }) {
  const { listing, dates, guests, price, policy } = booking;
  const place = [listing.neighborhood, listing.city].filter(Boolean).join(", ");

  return (
    <section
      aria-labelledby="lookup-result-heading"
      data-testid="lookup-result"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 md:px-6">
        <div>
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">
            Booking found
          </p>
          <h2 id="lookup-result-heading" className="mt-0.5 text-lg font-semibold">
            <span className="font-mono tracking-wider">{booking.reference}</span>
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_CLASS[booking.status]}`}
          >
            {STATUS_LABEL[booking.status]}
          </span>
          <span className="inline-flex items-center rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground">
            {PAYMENT_LABEL[booking.paymentStatus]}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-5 px-5 py-5 md:px-6">
        <div className="flex gap-4">
          <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-24">
            {listing.cover ? (
              <Image
                src={listing.cover.url}
                alt={listing.cover.alt}
                fill
                sizes="96px"
                className="object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                No photo
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <Link
              href={`/listings/${listing.slug}`}
              className="line-clamp-2 font-medium text-foreground hover:underline"
            >
              {listing.title}
            </Link>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden />
              {place}
            </p>
            {booking.status === "CONFIRMED" && listing.address && (
              <p className="mt-1 text-sm text-foreground">
                <span className="text-muted-foreground">Address: </span>
                {listing.address}
              </p>
            )}
          </div>
        </div>

        <dl className="grid gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <CalendarDays className="size-3.5 text-primary" aria-hidden />
              Dates
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {formatDateRangeIST(dates.checkIn, dates.checkOut)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {dates.nights} {dates.nights === 1 ? "night" : "nights"} · check-in{" "}
              {formatDateIST(dates.checkIn, "long")}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <Users className="size-3.5 text-primary" aria-hidden />
              Guests
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {formatGuestsLabel(guests)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              Check-in after {formatTimeLabel(listing.checkInTime)} IST
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <CreditCard className="size-3.5 text-primary" aria-hidden />
              Total
            </dt>
            <dd className="mt-1 text-sm font-semibold text-foreground tabular-nums">
              {price.totalFormatted}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              Incl. fees &amp; taxes
            </dd>
          </div>
        </dl>

        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-sm font-semibold text-foreground">
            {policy.label} cancellation policy
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {policy.summary}
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button asChild className="h-11 text-base sm:flex-1">
            <Link href={`/booking/${booking.reference}`}>
              {booking.status === "PENDING"
                ? "Complete payment"
                : "View booking details"}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 text-base">
            <Link href={`/listings/${listing.slug}`}>View stay</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
