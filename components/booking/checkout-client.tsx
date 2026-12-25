"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import type { CheckoutListing } from "@/lib/booking-service";
import type {
  AlternativeRange,
  CreateBookingResponse,
  GuestCountsDto,
} from "@/lib/booking-types";
import { CANCELLATION_POLICIES } from "@/lib/constants";
import {
  formatDateRangeIST,
  formatDateTimeIST,
  formatINR,
  formatTimeLabel,
  nightsBetween,
  normalizeIndianPhone,
} from "@/lib/utils";
import { clampGuests, formatGuestsLabel } from "@/lib/guests";
import { launchRazorpayCheckout, completeMockPayment } from "@/lib/client-payments";
import { BookingProvider, useBooking } from "@/components/booking/booking-context";
import { DateRangePicker } from "@/components/booking/date-range-picker-lazy";
import { usePriceQuote } from "@/components/booking/use-price-quote";
import { GuestStepper } from "@/components/search/guest-stepper";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Trip = {
  checkIn: string;
  checkOut: string;
  guests: GuestCountsDto;
};

type FieldErrors = Partial<
  Record<"name" | "email" | "phone" | "notes" | "acceptPolicy", string>
>;

type Conflict = {
  title: string;
  message: string;
  alternatives: AlternativeRange[];
} | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 2) return "Enter the guest's full name.";
  if (trimmed.length > 100) return "Name must be 100 characters or fewer.";
  return null;
}

function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Enter your email address.";
  if (!EMAIL_RE.test(trimmed) || trimmed.length > 254) {
    return "Enter a valid email address.";
  }
  return null;
}

function validatePhone(value: string): string | null {
  if (!value.trim()) return "Enter your mobile number.";
  if (!normalizeIndianPhone(value)) {
    return "Enter a valid 10-digit Indian mobile number.";
  }
  return null;
}

function validateNotes(value: string): string | null {
  return value.trim().length > 1000 ? "Notes must be 1,000 characters or fewer." : null;
}

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rohouse-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function PriceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="shrink-0 text-foreground tabular-nums">{value}</span>
    </div>
  );
}

export function CheckoutClient({
  listing,
  initial,
}: {
  listing: CheckoutListing;
  initial: Trip;
}) {
  const router = useRouter();
  const [trip, setTrip] = useState<Trip>({
    checkIn: initial.checkIn,
    checkOut: initial.checkOut,
    guests: clampGuests(initial.guests, listing.maxGuests),
  });
  const [editorOpen, setEditorOpen] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [acceptPolicy, setAcceptPolicy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [summaryErrors, setSummaryErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict>(null);
  const [submitting, setSubmitting] = useState(false);

  const [pendingPayment, setPendingPayment] = useState<CreateBookingResponse | null>(
    null,
  );
  const [mockDialogOpen, setMockDialogOpen] = useState(false);
  const [payBusy, setPayBusy] = useState<"upi" | "card" | "checkout" | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  const idempotencyRef = useRef<{ key: string; signature: string } | null>(null);

  const quoteState = usePriceQuote({
    listingId: listing.id,
    checkIn: trip.checkIn,
    checkOut: trip.checkOut,
    adults: trip.guests.adults,
    children: trip.guests.children,
    infants: trip.guests.infants,
  });
  const quote = quoteState.quote;
  const nights = nightsBetween(trip.checkIn, trip.checkOut);
  const policy = CANCELLATION_POLICIES[listing.cancellationPolicy];
  const nightlySumPaise = quote ? quote.nightlyTotalPaise + quote.discountPaise : 0;
  const avgNightlyPaise =
    quote && quote.nights > 0 ? nightlySumPaise / quote.nights : 0;
  const uniformNightly = Number.isInteger(avgNightlyPaise);
  const extraGuests = Math.max(
    0,
    trip.guests.adults + trip.guests.children - listing.includedGuests,
  );
  const isAvailable = Boolean(quote?.available && !quoteState.error);

  function applyTrip(next: Trip) {
    setTrip(next);
    setConflict(null);
    setSubmitError(null);
    idempotencyRef.current = null;
  }

  function applyAlternative(alternative: AlternativeRange) {
    applyTrip({
      checkIn: alternative.checkIn,
      checkOut: alternative.checkOut,
      guests: trip.guests,
    });
  }

  function validateField(
    field: "name" | "email" | "phone" | "notes",
    value: string,
  ): void {
    const message =
      field === "name"
        ? validateName(value)
        : field === "email"
          ? validateEmail(value)
          : field === "phone"
            ? validatePhone(value)
            : validateNotes(value);
    setFieldErrors((previous) => ({
      ...previous,
      [field]: message ?? undefined,
    }));
  }

  function validateAll(): { errors: FieldErrors; messages: string[] } {
    const errors: FieldErrors = {};
    const nameError = validateName(name);
    const emailError = validateEmail(email);
    const phoneError = validatePhone(phone);
    const notesError = validateNotes(notes);
    if (nameError) errors.name = nameError;
    if (emailError) errors.email = emailError;
    if (phoneError) errors.phone = phoneError;
    if (notesError) errors.notes = notesError;
    if (!acceptPolicy) {
      errors.acceptPolicy = "Please accept the cancellation policy to continue.";
    }
    return { errors, messages: Object.values(errors).filter(Boolean) as string[] };
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const { errors, messages } = validateAll();
    setFieldErrors(errors);
    setSummaryErrors(messages);
    if (messages.length > 0) {
      const firstField = Object.keys(errors)[0];
      if (firstField) {
        const target = document.getElementById(`guest-${firstField}`);
        target?.focus();
      }
      return;
    }
    if (!isAvailable) {
      setSubmitError(
        "Those dates aren't available right now. Pick different dates or use an alternative below.",
      );
      return;
    }

    const payload = {
      listingId: listing.id,
      checkIn: trip.checkIn,
      checkOut: trip.checkOut,
      adults: trip.guests.adults,
      children: trip.guests.children,
      infants: trip.guests.infants,
      guest: {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
      },
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      acceptPolicy: true,
    };
    const signature = JSON.stringify(payload);
    if (!idempotencyRef.current || idempotencyRef.current.signature !== signature) {
      idempotencyRef.current = { key: newIdempotencyKey(), signature };
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyRef.current.key,
        },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as
        | (CreateBookingResponse & {
            error?: {
              code?: string;
              message?: string;
              details?: {
                reason?: string;
                alternatives?: AlternativeRange[];
                fields?: Array<{ path: string; message: string }>;
                retryAfterSeconds?: number;
              };
            };
          })
        | null;

      if (response.status === 201 && body?.bookingReference) {
        idempotencyRef.current = null;
        setSubmitting(false);
        setPendingPayment(body);
        setPayError(null);
        if (body.mock) {
          setMockDialogOpen(true);
        } else {
          void launchCheckout(body);
        }
        return;
      }

      const code = body?.error?.code;
      const message = body?.error?.message ?? "Something went wrong. Please try again.";

      if (response.status === 422 && code === "VALIDATION_ERROR") {
        const nextErrors: FieldErrors = {};
        const otherMessages: string[] = [];
        for (const field of body?.error?.details?.fields ?? []) {
          if (field.path === "guest.name") nextErrors.name = field.message;
          else if (field.path === "guest.email") nextErrors.email = field.message;
          else if (field.path === "guest.phone") nextErrors.phone = field.message;
          else if (field.path === "notes") nextErrors.notes = field.message;
          else if (field.path === "acceptPolicy")
            nextErrors.acceptPolicy = field.message;
          else otherMessages.push(field.message);
        }
        setFieldErrors(nextErrors);
        setSummaryErrors([
          ...(Object.values(nextErrors).filter(Boolean) as string[]),
          ...otherMessages,
        ]);
      } else if (response.status === 409 && code === "DATE_UNAVAILABLE") {
        idempotencyRef.current = null;
        setConflict({
          title: "Those dates were just booked",
          message:
            message ||
            "Another guest reserved these dates while you were checking out. Pick an alternative range below.",
          alternatives: body?.error?.details?.alternatives ?? [],
        });
      } else if (response.status === 409) {
        idempotencyRef.current = null;
        setConflict({
          title: "We couldn't lock those dates",
          message,
          alternatives: [],
        });
      } else if (response.status === 422) {
        setConflict({ title: "Please check your stay", message, alternatives: [] });
      } else if (response.status === 429) {
        const retry = body?.error?.details?.retryAfterSeconds;
        setSubmitError(
          `${message}${typeof retry === "number" ? ` Try again in about ${retry} seconds.` : ""}`,
        );
      } else {
        setSubmitError(message);
      }
      setSubmitting(false);
    } catch {
      setSubmitError(
        "We couldn't reach RoHouse just now. Check your connection and try again — your dates stay held if the booking went through.",
      );
      setSubmitting(false);
    }
  }

  async function launchCheckout(payment: CreateBookingResponse) {
    setPayError(null);
    setPayBusy("checkout");
    await launchRazorpayCheckout({
      booking: payment,
      description: listing.title,
      onDismiss: () => setPayBusy(null),
      onPaid: () => {
        setPayBusy(null);
        router.push(`/booking/${payment.bookingReference}`);
      },
      onError: (message) => {
        setPayError(message);
        setPayBusy(null);
      },
    });
  }

  async function payWithMock(method: "upi" | "card") {
    if (!pendingPayment || payBusy) return;
    setPayBusy(method);
    setPayError(null);
    const result = await completeMockPayment(pendingPayment.bookingReference, method);
    if (result.ok) {
      setMockDialogOpen(false);
      setPayBusy(null);
      router.push(`/booking/${pendingPayment.bookingReference}`);
      return;
    }
    setPayError(result.message);
    setPayBusy(null);
  }

  return (
    <div className="container-page py-8 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
            <LockKeyhole className="size-3.5" aria-hidden />
            Secure checkout
          </p>
          <h1 className="mt-1 font-display text-3xl leading-tight tracking-tight md:text-4xl">
            Confirm and pay
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Step 2 of 2 · Review your trip and complete payment. Prices are in ₹ (INR).
          </p>
        </div>
        <Link
          href={`/listings/${listing.slug}?checkIn=${trip.checkIn}&checkOut=${trip.checkOut}&adults=${trip.guests.adults}`}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Back to stay
        </Link>
      </div>

      {conflict && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-warning/40 bg-warning/10 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0 text-warning"
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{conflict.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{conflict.message}</p>
              {conflict.alternatives.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    Nearest available ranges
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {conflict.alternatives.map((alternative) => (
                      <button
                        key={`${alternative.checkIn}-${alternative.checkOut}`}
                        type="button"
                        onClick={() => applyAlternative(alternative)}
                        className="rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                      >
                        <span className="block text-sm font-medium text-foreground">
                          {formatDateRangeIST(
                            alternative.checkIn,
                            alternative.checkOut,
                          )}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {alternative.nights}{" "}
                          {alternative.nights === 1 ? "night" : "nights"} ·{" "}
                          <span className="font-semibold text-foreground tabular-nums">
                            {formatINR(alternative.totalPaise)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {pendingPayment && !mockDialogOpen && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary-soft p-4"
        >
          <div>
            <p className="text-sm font-semibold text-foreground">
              Your dates are held — complete payment to confirm
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Booking {pendingPayment.bookingReference} ·{" "}
              {formatINR(pendingPayment.amountPaise)} · hold expires{" "}
              {formatDateTimeIST(pendingPayment.expiresAt)} IST
            </p>
          </div>
          <Button
            type="button"
            disabled={payBusy !== null}
            onClick={() => {
              if (pendingPayment.mock) setMockDialogOpen(true);
              else void launchCheckout(pendingPayment);
            }}
          >
            {payBusy === "checkout" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Opening checkout…
              </>
            ) : (
              "Complete payment"
            )}
          </Button>
        </div>
      )}

      {payError && !mockDialogOpen && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {payError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col gap-6 lg:col-span-7">
          {/* Trip summary */}
          <section
            aria-labelledby="trip-heading"
            className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                  Step 1 · Your trip
                </p>
                <h2 id="trip-heading" className="mt-1 text-lg font-semibold">
                  Your stay
                </h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditorOpen(true)}
              >
                Change dates or guests
              </Button>
            </div>
            <div className="mt-4 flex gap-4">
              <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-28">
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
                <Link
                  href={`/listings/${listing.slug}`}
                  className="line-clamp-2 font-medium text-foreground hover:underline"
                >
                  {listing.title}
                </Link>
                <p className="mt-1 text-sm text-muted-foreground">
                  {[listing.neighborhood, listing.city].filter(Boolean).join(", ")}
                </p>
                <dl className="mt-3 grid gap-1.5 text-sm">
                  <div className="flex items-center gap-2">
                    <CalendarDays
                      className="size-4 shrink-0 text-primary"
                      aria-hidden
                    />
                    <dt className="sr-only">Dates</dt>
                    <dd className="text-foreground">
                      {formatDateRangeIST(trip.checkIn, trip.checkOut)} · {nights}{" "}
                      {nights === 1 ? "night" : "nights"}
                    </dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <Users className="size-4 shrink-0 text-primary" aria-hidden />
                    <dt className="sr-only">Guests</dt>
                    <dd className="text-foreground">
                      {formatGuestsLabel(trip.guests)} · up to {listing.maxGuests}{" "}
                      {listing.maxGuests === 1 ? "guest" : "guests"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
              <span>
                Check-in after {formatTimeLabel(listing.checkInTime)} IST · check-out
                before {formatTimeLabel(listing.checkOutTime)} IST
              </span>
              <span>
                {listing.minNights}-night minimum
                {listing.advanceNoticeDays > 0
                  ? ` · ${listing.advanceNoticeDays}-day advance notice`
                  : ""}
              </span>
            </div>
          </section>

          {/* Guest form */}
          <form
            id="checkout-form"
            noValidate
            onSubmit={submitBooking}
            aria-labelledby="guest-heading"
            className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] md:p-6"
          >
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">
              Step 2 · Payment
            </p>
            <h2 id="guest-heading" className="mt-1 text-lg font-semibold">
              Guest details
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              We&apos;ll send your confirmation and check-in details to these.
            </p>

            {summaryErrors.length > 0 && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                <p className="font-semibold">Please fix the following:</p>
                <ul className="mt-1 list-disc pl-5">
                  {summaryErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {submitError}
              </div>
            )}

            <div className="mt-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="guest-name">Full name</Label>
                <Input
                  id="guest-name"
                  name="name"
                  autoComplete="name"
                  placeholder="e.g. Ananya Sharma"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (fieldErrors.name)
                      setFieldErrors((p) => ({ ...p, name: undefined }));
                  }}
                  onBlur={() => validateField("name", name)}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? "guest-name-error" : undefined}
                  className="h-10"
                />
                {fieldErrors.name && (
                  <p id="guest-name-error" className="text-xs text-destructive">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="guest-email">Email</Label>
                  <Input
                    id="guest-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((p) => ({ ...p, email: undefined }));
                      }
                    }}
                    onBlur={() => validateField("email", email)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={
                      fieldErrors.email ? "guest-email-error" : undefined
                    }
                    className="h-10"
                  />
                  {fieldErrors.email && (
                    <p id="guest-email-error" className="text-xs text-destructive">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="guest-phone">Mobile number</Label>
                  <div className="flex">
                    <span className="flex h-10 items-center rounded-l-lg border border-r-0 border-input bg-muted px-2.5 text-sm text-muted-foreground">
                      +91
                    </span>
                    <Input
                      id="guest-phone"
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder="98765 43210"
                      value={phone}
                      onChange={(event) => {
                        setPhone(event.target.value);
                        if (fieldErrors.phone) {
                          setFieldErrors((p) => ({ ...p, phone: undefined }));
                        }
                      }}
                      onBlur={() => validateField("phone", phone)}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={
                        fieldErrors.phone ? "guest-phone-error" : undefined
                      }
                      className="h-10 rounded-l-none"
                    />
                  </div>
                  {fieldErrors.phone && (
                    <p id="guest-phone-error" className="text-xs text-destructive">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="guest-notes">
                  Anything the host should know?{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="guest-notes"
                  name="notes"
                  rows={3}
                  placeholder="e.g. Late arrival around 10 pm"
                  value={notes}
                  onChange={(event) => {
                    setNotes(event.target.value);
                    if (fieldErrors.notes) {
                      setFieldErrors((p) => ({ ...p, notes: undefined }));
                    }
                  }}
                  onBlur={() => validateField("notes", notes)}
                  aria-invalid={Boolean(fieldErrors.notes)}
                  aria-describedby={fieldErrors.notes ? "guest-notes-error" : undefined}
                />
                {fieldErrors.notes && (
                  <p id="guest-notes-error" className="text-xs text-destructive">
                    {fieldErrors.notes}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-4">
                <p className="text-sm font-semibold text-foreground">
                  {policy.label} cancellation policy
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {policy.summary}
                </p>
                <div className="mt-3 flex items-start gap-2.5">
                  <Checkbox
                    id="guest-acceptPolicy"
                    checked={acceptPolicy}
                    onCheckedChange={(checked) => {
                      setAcceptPolicy(checked === true);
                      if (checked === true) {
                        setFieldErrors((p) => ({ ...p, acceptPolicy: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.acceptPolicy)}
                    aria-describedby={
                      fieldErrors.acceptPolicy ? "guest-acceptPolicy-error" : undefined
                    }
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor="guest-acceptPolicy"
                    className="text-sm leading-snug font-normal text-foreground"
                  >
                    I have read and accept the cancellation policy and house rules.
                  </Label>
                </div>
                {fieldErrors.acceptPolicy && (
                  <p
                    id="guest-acceptPolicy-error"
                    className="mt-1.5 text-xs text-destructive"
                  >
                    {fieldErrors.acceptPolicy}
                  </p>
                )}
              </div>
            </div>

            <Button
              type="submit"
              disabled={submitting || !isAvailable}
              className="mt-5 h-11 w-full text-base lg:hidden"
            >
              {submitting
                ? "Reserving your dates…"
                : quote
                  ? `Confirm and pay ${quote.totalFormatted}`
                  : "Confirm and pay"}
            </Button>
          </form>
        </div>

        {/* Price panel */}
        <aside aria-label="Price breakdown" className="lg:col-span-5">
          <div className="flex flex-col gap-4 lg:sticky lg:top-24">
            <section
              aria-labelledby="price-heading"
              className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] md:p-6"
            >
              <h2 id="price-heading" className="text-lg font-semibold">
                Price breakdown
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <CalendarDays className="size-3.5 text-primary" aria-hidden />
                {formatDateRangeIST(trip.checkIn, trip.checkOut)} · {nights}{" "}
                {nights === 1 ? "night" : "nights"}
              </p>

              <div className="mt-4 rounded-xl border border-border">
                {quoteState.error ? (
                  <div className="px-4 py-4" role="status">
                    <p className="text-sm text-warning">{quoteState.error}</p>
                    {quoteState.alternatives.length > 0 && (
                      <div className="mt-3 flex flex-col gap-2">
                        {quoteState.alternatives.map((alternative) => (
                          <button
                            key={`${alternative.checkIn}-${alternative.checkOut}`}
                            type="button"
                            onClick={() => applyAlternative(alternative)}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm transition-colors hover:border-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                          >
                            <span className="font-medium text-foreground">
                              {formatDateRangeIST(
                                alternative.checkIn,
                                alternative.checkOut,
                              )}
                            </span>
                            <span className="shrink-0 text-foreground tabular-nums">
                              {formatINR(alternative.totalPaise)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : quote ? (
                  <div
                    className={`flex flex-col gap-2.5 px-4 py-4 transition-opacity duration-150 ${
                      quoteState.loading ? "opacity-60" : "opacity-100"
                    }`}
                    aria-live="polite"
                    aria-busy={quoteState.loading}
                  >
                    <PriceRow
                      label={
                        uniformNightly
                          ? `${formatINR(avgNightlyPaise)} × ${quote.nights} ${quote.nights === 1 ? "night" : "nights"}`
                          : `Nightly rate × ${quote.nights} ${quote.nights === 1 ? "night" : "nights"}`
                      }
                      value={formatINR(nightlySumPaise)}
                    />
                    {quote.discountPaise > 0 && (
                      <PriceRow
                        label="Long-stay discount"
                        value={`−${formatINR(quote.discountPaise)}`}
                      />
                    )}
                    {quote.extraGuestFeePaise > 0 && (
                      <PriceRow
                        label={`Extra guest fee (${extraGuests} × ${formatINR(listing.extraGuestFeePaise)} × ${quote.nights})`}
                        value={formatINR(quote.extraGuestFeePaise)}
                      />
                    )}
                    {quote.cleaningFeePaise > 0 && (
                      <PriceRow
                        label="Cleaning fee"
                        value={formatINR(quote.cleaningFeePaise)}
                      />
                    )}
                    <PriceRow
                      label={`Service fee (${quote.serviceFeePct}%)`}
                      value={formatINR(quote.serviceFeePaise)}
                    />
                    {quote.taxPaise > 0 && (
                      <PriceRow
                        label={`Tax (${quote.taxPct}%)`}
                        value={formatINR(quote.taxPaise)}
                      />
                    )}
                    <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-3 text-base font-semibold">
                      <span>Total</span>
                      <span className="tabular-nums" data-testid="checkout-total">
                        {quote.totalFormatted}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="px-4 py-4 text-sm text-muted-foreground">
                    Checking availability and price…
                  </p>
                )}
              </div>

              <Button
                type="submit"
                form="checkout-form"
                disabled={submitting || !isAvailable}
                className="mt-4 h-11 w-full text-base"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Reserving your dates…
                  </>
                ) : quote?.available ? (
                  <>
                    Confirm and pay {quote.totalFormatted}
                    <ArrowRight className="size-4" aria-hidden />
                  </>
                ) : (
                  "Confirm and pay"
                )}
              </Button>
              <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
                <LockKeyhole className="size-3.5 shrink-0" aria-hidden />
                Payments secured by Razorpay · UPI, cards &amp; netbanking
              </p>
              <p className="mt-1 text-center text-xs text-muted-foreground">
                We hold your dates for 15 minutes while you pay. You won&apos;t be
                charged until you complete payment.
              </p>
            </section>

            <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-success"
                aria-hidden
              />
              <p>
                <span className="font-medium text-foreground">Verified stay.</span>{" "}
                Every RoHouse listing is reviewed by our team. Exact address and host
                contact are shared once your booking is confirmed.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Date + guest editor dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[90vh] max-w-[calc(100%-1.5rem)] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Change dates or guests</DialogTitle>
            <DialogDescription>
              Pick an available check-in and check-out. Prices update from live
              availability as soon as you apply.
            </DialogDescription>
          </DialogHeader>
          <BookingProvider
            initialCheckIn={trip.checkIn}
            initialCheckOut={trip.checkOut}
            initialAdults={trip.guests.adults}
            initialChildren={trip.guests.children}
            initialInfants={trip.guests.infants}
            maxGuests={listing.maxGuests}
          >
            <TripEditorBody
              listingId={listing.id}
              maxGuests={listing.maxGuests}
              onCancel={() => setEditorOpen(false)}
              onApply={(checkIn, checkOut, guests) => {
                applyTrip({ checkIn, checkOut, guests });
                setEditorOpen(false);
              }}
            />
          </BookingProvider>
        </DialogContent>
      </Dialog>

      {/* Simulated Razorpay Checkout (placeholder keys only) */}
      <Dialog
        open={mockDialogOpen && pendingPayment !== null}
        onOpenChange={(open) => {
          if (!open && !payBusy) setMockDialogOpen(false);
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          {pendingPayment && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CreditCard className="size-4 text-primary" aria-hidden />
                  Razorpay Checkout · test mode
                </DialogTitle>
                <DialogDescription>
                  Booking{" "}
                  <span className="font-medium text-foreground">
                    {pendingPayment.bookingReference}
                  </span>{" "}
                  · dates held until {formatDateTimeIST(pendingPayment.expiresAt)} IST.
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-xl border border-border bg-muted/40 px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Amount payable
                </p>
                <p className="mt-0.5 text-2xl font-semibold text-foreground tabular-nums">
                  {formatINR(pendingPayment.amountPaise)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{listing.title}</p>
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                Razorpay test keys are not configured, so RoHouse is running its
                built-in simulated checkout. Choose a test method — no real money moves,
                and the signature is still verified server-side.
              </p>

              {payError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive"
                >
                  {payError}
                </p>
              )}

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  className="h-11 w-full text-base"
                  disabled={payBusy !== null}
                  onClick={() => void payWithMock("upi")}
                >
                  {payBusy === "upi" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Smartphone className="size-4" aria-hidden />
                  )}
                  {payBusy === "upi" ? "Paying via UPI…" : "Pay with test UPI"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full text-base"
                  disabled={payBusy !== null}
                  onClick={() => void payWithMock("card")}
                >
                  {payBusy === "card" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <CreditCard className="size-4" aria-hidden />
                  )}
                  {payBusy === "card" ? "Paying by card…" : "Pay with test card"}
                </Button>
                <button
                  type="button"
                  disabled={payBusy !== null}
                  onClick={() => setMockDialogOpen(false)}
                  className="mt-1 text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
                >
                  I&apos;ll pay later (dates stay held for 15 minutes)
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TripEditorBody({
  listingId,
  maxGuests,
  onApply,
  onCancel,
}: {
  listingId: string;
  maxGuests: number;
  onApply: (checkIn: string, checkOut: string, guests: GuestCountsDto) => void;
  onCancel: () => void;
}) {
  const { selection, guests, setGuests } = useBooking();
  const { checkIn, checkOut } = selection;
  const nights =
    checkIn && checkOut && nightsBetween(checkIn, checkOut) > 0
      ? nightsBetween(checkIn, checkOut)
      : 0;
  const canApply = Boolean(checkIn && checkOut && nights > 0);

  return (
    <div className="flex flex-col gap-5">
      <DateRangePicker listingId={listingId} />
      <div className="border-t border-border pt-4">
        <p className="mb-3 text-sm font-semibold text-foreground">Guests</p>
        <GuestStepper value={guests} onChange={setGuests} maxGuests={maxGuests} />
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <CheckCircle2 className="size-3.5 text-success" aria-hidden />
          Up to {maxGuests} {maxGuests === 1 ? "guest" : "guests"} · infants stay free.
        </p>
      </div>
      <DialogFooter className="-mx-4 -mb-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!canApply}
          onClick={() => {
            if (checkIn && checkOut && nights > 0) onApply(checkIn, checkOut, guests);
          }}
        >
          {canApply
            ? `Apply · ${nights} ${nights === 1 ? "night" : "nights"}`
            : "Select dates"}
        </Button>
      </DialogFooter>
    </div>
  );
}
