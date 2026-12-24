"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Building2,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileDown,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { handleAdminError } from "@/components/admin/errors";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/admin/booking-status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { AdminApiError, adminFetch, fieldErrorsToMap } from "@/lib/admin/client";
import { policyDetails } from "@/lib/booking-policy";
import type { CancellationPolicyKey } from "@/lib/constants";
import type {
  AdminBookingDetailResult,
  BookingTimelineEvent,
} from "@/lib/admin/bookings";
import { formatGuestsLabel } from "@/lib/guests";
import {
  formatDateRangeIST,
  formatDateTimeIST,
  formatINR,
  formatIndianPhone,
  formatTimeLabel,
  isValidIsoDate,
  nightsBetween,
} from "@/lib/utils";

type DateAlternative = {
  checkIn: string;
  checkOut: string;
  nights: number;
  totalPaise: number;
};

function readAlternatives(details: Record<string, unknown>): DateAlternative[] {
  const raw = details.alternatives;
  if (!Array.isArray(raw)) return [];
  const out: DateAlternative[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (
      typeof record.checkIn === "string" &&
      typeof record.checkOut === "string" &&
      typeof record.nights === "number" &&
      typeof record.totalPaise === "number"
    ) {
      out.push({
        checkIn: record.checkIn,
        checkOut: record.checkOut,
        nights: record.nights,
        totalPaise: record.totalPaise,
      });
    }
  }
  return out;
}

const SOURCE_LABELS: Record<string, string> = {
  WEB: "Website checkout",
  MANUAL: "Manual booking",
};

const TIMELINE_ICON: Record<
  BookingTimelineEvent["type"],
  { icon: typeof Clock; tone: string }
> = {
  created: { icon: Plus, tone: "bg-muted text-muted-foreground" },
  paid: { icon: CreditCard, tone: "bg-primary-soft text-primary" },
  confirmed: { icon: CheckCircle2, tone: "bg-success/10 text-success" },
  completed: { icon: CheckCheck, tone: "bg-success/10 text-success" },
  cancelled: { icon: XCircle, tone: "bg-destructive/10 text-destructive" },
  refunded: { icon: RotateCcw, tone: "bg-warning/10 text-warning" },
};

/**
 * Booking detail drawer: price breakdown, guest contact, notes editor,
 * confirm / complete / reschedule (re-validated) / cancel with reason and
 * optional refund, plus the booking timeline. Fetches `/api/admin/bookings/:id`.
 */
export function BookingDrawer({
  bookingId,
  onOpenChange,
  onUpdated,
}: {
  bookingId: string | null;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}) {
  return (
    <Sheet open={bookingId !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        {bookingId ? (
          <BookingDrawerContent
            key={bookingId}
            bookingId={bookingId}
            onClose={() => onOpenChange(false)}
            onUpdated={onUpdated}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function BookingDrawerContent({
  bookingId,
  onClose,
  onUpdated,
}: {
  bookingId: string;
  onClose: () => void;
  onUpdated?: () => void;
}) {
  const router = useRouter();

  const [detail, setDetail] = useState<AdminBookingDetailResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [notesDraft, setNotesDraft] = useState("");
  const [notesError, setNotesError] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);

  const [actionBusy, setActionBusy] = useState<"confirm" | "complete" | null>(null);

  const [editingDates, setEditingDates] = useState(false);
  const [dateIn, setDateIn] = useState("");
  const [dateOut, setDateOut] = useState("");
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});
  const [dateBanner, setDateBanner] = useState<string | null>(null);
  const [dateAlts, setDateAlts] = useState<DateAlternative[]>([]);
  const [savingDates, setSavingDates] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelRefund, setCancelRefund] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await adminFetch<AdminBookingDetailResult>(
          `/api/admin/bookings/${bookingId}`,
        );
        if (cancelled) return;
        setDetail(data);
        setNotesDraft(data.booking.notes ?? "");
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof AdminApiError
            ? error.message
            : "We couldn't load this booking. Please try again.";
        setLoadError(message);
        handleAdminError(error, router, "/admin/bookings");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookingId, router]);

  const loading = detail === null && loadError === null;
  const booking = detail?.booking ?? null;
  const notesDirty = booking ? notesDraft !== (booking.notes ?? "") : false;
  const policy = booking
    ? policyDetails(booking.listing.cancellationPolicy as CancellationPolicyKey)
    : null;

  async function saveNotes() {
    if (!booking || savingNotes) return;
    setSavingNotes(true);
    setNotesError(null);
    try {
      const next = await adminFetch<AdminBookingDetailResult>(
        `/api/admin/bookings/${booking.id}`,
        { method: "PATCH", body: { notes: notesDraft } },
      );
      setDetail(next);
      setNotesDraft(next.booking.notes ?? "");
      toast.success("Notes saved.");
      onUpdated?.();
    } catch (error) {
      if (error instanceof AdminApiError) {
        const fields = fieldErrorsToMap(error.fields);
        if (fields.notes) setNotesError(fields.notes);
      }
      handleAdminError(error, router, "/admin/bookings");
    } finally {
      setSavingNotes(false);
    }
  }

  async function changeStatus(status: "CONFIRMED" | "COMPLETED") {
    if (!booking || actionBusy) return;
    setActionBusy(status === "CONFIRMED" ? "confirm" : "complete");
    try {
      const next = await adminFetch<AdminBookingDetailResult>(
        `/api/admin/bookings/${booking.id}`,
        { method: "PATCH", body: { status } },
      );
      setDetail(next);
      if (status === "CONFIRMED") {
        toast.success("Booking confirmed.", {
          description: "The guest has been sent a confirmation email.",
        });
      } else {
        toast.success("Stay marked as completed.");
      }
      onUpdated?.();
    } catch (error) {
      handleAdminError(error, router, "/admin/bookings");
    } finally {
      setActionBusy(null);
    }
  }

  function startDateEdit() {
    if (!booking) return;
    setEditingDates(true);
    setDateIn(booking.checkIn);
    setDateOut(booking.checkOut);
    setDateErrors({});
    setDateBanner(null);
    setDateAlts([]);
  }

  async function saveDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!booking || savingDates) return;
    const errors: Record<string, string> = {};
    if (!isValidIsoDate(dateIn)) errors.checkIn = "Pick a valid check-in date.";
    if (!isValidIsoDate(dateOut)) errors.checkOut = "Pick a valid check-out date.";
    const nights =
      isValidIsoDate(dateIn) && isValidIsoDate(dateOut)
        ? nightsBetween(dateIn, dateOut)
        : NaN;
    if (!errors.checkOut && !(Number.isFinite(nights) && nights > 0)) {
      errors.checkOut = "Check-out must be after check-in.";
    }
    if (Object.keys(errors).length > 0) {
      setDateErrors(errors);
      return;
    }

    setSavingDates(true);
    setDateErrors({});
    setDateBanner(null);
    setDateAlts([]);
    try {
      const next = await adminFetch<AdminBookingDetailResult>(
        `/api/admin/bookings/${booking.id}`,
        { method: "PATCH", body: { checkIn: dateIn, checkOut: dateOut } },
      );
      setDetail(next);
      setEditingDates(false);
      toast.success("Dates updated.", {
        description: `${next.booking.nights} ${
          next.booking.nights === 1 ? "night" : "nights"
        } · new total ${formatINR(next.booking.totalPaise)}`,
      });
      onUpdated?.();
    } catch (error) {
      if (error instanceof AdminApiError) {
        const mapped = fieldErrorsToMap(error.fields);
        const nextErrors: Record<string, string> = {};
        if (mapped.checkIn) nextErrors.checkIn = mapped.checkIn;
        if (mapped.checkOut) nextErrors.checkOut = mapped.checkOut;
        setDateErrors(nextErrors);
        setDateBanner(error.message);
        setDateAlts(readAlternatives(error.details));
      }
      handleAdminError(error, router, "/admin/bookings");
    } finally {
      setSavingDates(false);
    }
  }

  function openCancelDialog() {
    setCancelReason("");
    setCancelRefund(false);
    setCancelError(null);
    setCancelOpen(true);
  }

  async function submitCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!booking || cancelling) return;
    const reason = cancelReason.trim();
    if (reason.length < 2) {
      setCancelError("Add a short reason for the cancellation.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const result = await adminFetch<AdminBookingDetailResult & { refunded: boolean }>(
        `/api/admin/bookings/${booking.id}/cancel`,
        {
          method: "POST",
          body: {
            reason,
            refund: booking.paymentStatus === "PAID" ? cancelRefund : false,
          },
        },
      );
      setDetail({ booking: result.booking, timeline: result.timeline });
      setCancelOpen(false);
      toast.success(`Booking ${booking.reference} cancelled.`, {
        description: result.refunded
          ? "Payment marked as refunded. Process the refund manually."
          : "Dates released and the guest has been notified.",
      });
      onUpdated?.();
    } catch (error) {
      if (error instanceof AdminApiError) {
        const mapped = fieldErrorsToMap(error.fields);
        setCancelError(mapped.reason ?? error.message);
      }
      handleAdminError(error, router, "/admin/bookings");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <>
      <SheetHeader className="border-b border-border px-5 py-4">
        <SheetTitle className="flex flex-wrap items-center gap-2 text-base">
          {booking ? (
            <>
              <span className="font-mono text-sm tracking-tight text-primary">
                {booking.reference}
              </span>
              <span className="font-semibold text-foreground">{booking.guestName}</span>
            </>
          ) : (
            "Booking details"
          )}
        </SheetTitle>
        <SheetDescription>
          {booking
            ? `${booking.listing.title} · ${booking.listing.city}`
            : "Review stay, guest details, payment and timeline."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <div className="space-y-4" aria-label="Loading booking">
            <div className="h-20 animate-pulse rounded-xl bg-muted" />
            <div className="h-36 animate-pulse rounded-xl bg-muted" />
            <div className="h-32 animate-pulse rounded-xl bg-muted" />
            <div className="h-40 animate-pulse rounded-xl bg-muted" />
          </div>
        ) : loadError || !booking ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-12 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertCircle className="size-5" aria-hidden />
            </span>
            <p className="mt-3 text-sm font-medium text-foreground">
              {loadError ?? "We couldn't load this booking."}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={onClose}
            >
              Close
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Status + actions */}
            <section className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <BookingStatusBadge status={booking.status} />
                <PaymentStatusBadge status={booking.paymentStatus} />
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {SOURCE_LABELS[booking.source] ?? booking.source}
                </span>
              </div>

              {booking.status === "CANCELLED" ? (
                <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <p className="font-medium">Cancelled</p>
                  <p className="mt-0.5 text-xs">
                    {booking.cancellationReason ?? "No reason recorded."}
                    {booking.cancelledAt
                      ? ` · ${formatDateTimeIST(booking.cancelledAt)}`
                      : ""}
                  </p>
                </div>
              ) : null}
              {booking.status === "COMPLETED" ? (
                <div className="mt-3 rounded-lg border border-primary/20 bg-primary-soft px-3 py-2 text-sm text-primary">
                  Stay completed
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    · {formatDateTimeIST(booking.updatedAt)}
                  </span>
                </div>
              ) : null}

              {booking.status === "PENDING" || booking.status === "CONFIRMED" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {booking.status === "PENDING" ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void changeStatus("CONFIRMED")}
                      disabled={actionBusy !== null}
                    >
                      {actionBusy === "confirm" ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <CheckCircle2 className="size-4" aria-hidden />
                      )}
                      Confirm booking
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void changeStatus("COMPLETED")}
                      disabled={actionBusy !== null}
                    >
                      {actionBusy === "complete" ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <CheckCheck className="size-4" aria-hidden />
                      )}
                      Mark completed
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={startDateEdit}
                    disabled={actionBusy !== null}
                  >
                    <CalendarClock className="size-4" aria-hidden />
                    Modify dates
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={openCancelDialog}
                    disabled={actionBusy !== null}
                  >
                    <XCircle className="size-4" aria-hidden />
                    Cancel booking
                  </Button>
                </div>
              ) : null}

              {booking.status === "PENDING" && booking.expiresAt ? (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="size-3.5" aria-hidden />
                  Payment hold expires {formatDateTimeIST(booking.expiresAt)}
                </p>
              ) : null}
            </section>

            {/* Modify dates */}
            {editingDates ? (
              <section className="rounded-xl border border-primary/30 bg-card p-4">
                <h3 className="text-sm font-semibold text-foreground">
                  Modify stay dates
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Availability is re-checked against every other booking and block, then
                  the total is recomputed.
                </p>
                <form onSubmit={saveDates} className="mt-3 space-y-3" noValidate>
                  {dateBanner ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                    >
                      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>{dateBanner}</span>
                    </div>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="booking-date-in">Check-in</Label>
                      <Input
                        id="booking-date-in"
                        type="date"
                        value={dateIn}
                        max={dateOut || undefined}
                        onChange={(event) => {
                          setDateIn(event.target.value);
                          setDateAlts([]);
                        }}
                        aria-invalid={Boolean(dateErrors.checkIn)}
                      />
                      {dateErrors.checkIn ? (
                        <p className="text-xs text-destructive">{dateErrors.checkIn}</p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="booking-date-out">Check-out</Label>
                      <Input
                        id="booking-date-out"
                        type="date"
                        value={dateOut}
                        min={dateIn || undefined}
                        onChange={(event) => {
                          setDateOut(event.target.value);
                          setDateAlts([]);
                        }}
                        aria-invalid={Boolean(dateErrors.checkOut)}
                      />
                      {dateErrors.checkOut ? (
                        <p className="text-xs text-destructive">
                          {dateErrors.checkOut}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {dateAlts.length > 0 ? (
                    <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
                        <Sparkles className="size-3.5" aria-hidden />
                        Nearest available ranges
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {dateAlts.map((alt) => (
                          <button
                            key={`${alt.checkIn}-${alt.checkOut}`}
                            type="button"
                            onClick={() => {
                              setDateIn(alt.checkIn);
                              setDateOut(alt.checkOut);
                              setDateAlts([]);
                              setDateBanner(null);
                            }}
                            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                          >
                            <span className="block font-medium text-foreground">
                              {formatDateRangeIST(alt.checkIn, alt.checkOut)}
                            </span>
                            <span className="text-muted-foreground">
                              {alt.nights} {alt.nights === 1 ? "night" : "nights"} ·{" "}
                              {formatINR(alt.totalPaise)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingDates(false)}
                      disabled={savingDates}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={savingDates}>
                      {savingDates ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Save className="size-4" aria-hidden />
                      )}
                      Save dates
                    </Button>
                  </div>
                </form>
              </section>
            ) : null}

            {/* Stay */}
            <section className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-start gap-3">
                <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                  {booking.listing.cover ? (
                    <Image
                      src={booking.listing.cover.url}
                      alt={booking.listing.cover.alt ?? ""}
                      fill
                      sizes="56px"
                      className="object-cover"
                      unoptimized
                    />
                  ) : (
                    <Building2 className="size-5 text-muted-foreground" aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/listings/${booking.listing.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="line-clamp-2 text-sm font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {booking.listing.title}
                    </Link>
                    <Link
                      href={`/listings/${booking.listing.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open public listing"
                      className="mt-0.5 shrink-0 text-muted-foreground hover:text-primary"
                    >
                      <ExternalLink className="size-3.5" aria-hidden />
                    </Link>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3" aria-hidden />
                    {[booking.listing.neighborhood, booking.listing.city]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Stay</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {formatDateRangeIST(booking.checkIn, booking.checkOut)}
                  </dd>
                  <dd className="text-xs text-muted-foreground">
                    {booking.nights} {booking.nights === 1 ? "night" : "nights"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Guests</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                    <Users className="size-3.5 text-muted-foreground" aria-hidden />
                    {formatGuestsLabel({
                      adults: booking.adults,
                      children: booking.children,
                      infants: booking.infants,
                    })}
                  </dd>
                  <dd className="text-xs text-muted-foreground">
                    Check-in {formatTimeLabel(booking.listing.checkInTime)} · Check-out{" "}
                    {formatTimeLabel(booking.listing.checkOutTime)}
                  </dd>
                </div>
              </dl>

              {policy ? (
                <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {policy.label} cancellation policy
                  </span>{" "}
                  · {policy.summary}
                </p>
              ) : null}
            </section>

            {/* Price breakdown */}
            <section className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground">Price breakdown</h3>
              <dl className="mt-2 space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted-foreground">
                    Nightly subtotal ({booking.nights}{" "}
                    {booking.nights === 1 ? "night" : "nights"})
                  </dt>
                  <dd className="text-foreground tabular-nums">
                    {formatINR(booking.nightlyTotalPaise)}
                  </dd>
                </div>
                {booking.cleaningFeePaise > 0 ? (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Cleaning fee</dt>
                    <dd className="text-foreground tabular-nums">
                      {formatINR(booking.cleaningFeePaise)}
                    </dd>
                  </div>
                ) : null}
                {booking.extraGuestFeePaise > 0 ? (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Extra guest fee</dt>
                    <dd className="text-foreground tabular-nums">
                      {formatINR(booking.extraGuestFeePaise)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted-foreground">Service fee</dt>
                  <dd className="text-foreground tabular-nums">
                    {formatINR(booking.serviceFeePaise)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted-foreground">Tax (GST)</dt>
                  <dd className="text-foreground tabular-nums">
                    {formatINR(booking.taxPaise)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-border pt-2 text-base font-semibold">
                  <dt className="text-foreground">Total</dt>
                  <dd className="text-foreground tabular-nums">
                    {formatINR(booking.totalPaise)}
                  </dd>
                </div>
              </dl>
              {booking.paymentOrderId || booking.paymentId ? (
                <p className="mt-2 truncate text-[11px] text-muted-foreground">
                  Payment ref:{" "}
                  <span className="font-mono">
                    {booking.paymentId ?? booking.paymentOrderId}
                  </span>
                </p>
              ) : null}
            </section>

            {/* Guest */}
            <section className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">Guest</h3>
                {booking.guestId ? (
                  <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary">
                    Registered guest
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-sm font-medium text-foreground">
                {booking.guestName}
              </p>
              <div className="mt-1.5 space-y-1 text-sm">
                <a
                  href={`mailto:${booking.guestEmail}`}
                  className="flex items-center gap-1.5 break-all text-muted-foreground hover:text-primary hover:underline"
                >
                  <span className="inline-flex size-4 items-center justify-center text-xs font-semibold">
                    @
                  </span>
                  {booking.guestEmail}
                </a>
                {booking.guestPhone ? (
                  <a
                    href={`tel:${booking.guestPhone}`}
                    className="flex items-center gap-1.5 text-muted-foreground hover:text-primary hover:underline"
                  >
                    <Phone className="size-3.5" aria-hidden />
                    {formatIndianPhone(booking.guestPhone)}
                  </a>
                ) : null}
              </div>
            </section>

            {/* Notes */}
            <section className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="booking-notes" className="text-sm font-semibold">
                  Internal notes
                </Label>
                <span className="text-[11px] text-muted-foreground">
                  Only visible to the admin team
                </span>
              </div>
              <Textarea
                id="booking-notes"
                value={notesDraft}
                onChange={(event) => {
                  setNotesDraft(event.target.value);
                  setNotesError(null);
                }}
                placeholder="Add arrival details, special requests or follow-ups…"
                rows={3}
                maxLength={2000}
                className="mt-2"
                aria-invalid={Boolean(notesError)}
              />
              {notesError ? (
                <p className="mt-1 text-xs text-destructive">{notesError}</p>
              ) : null}
              <div className="mt-2 flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void saveNotes()}
                  disabled={!notesDirty || savingNotes}
                >
                  {savingNotes ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Save className="size-4" aria-hidden />
                  )}
                  Save notes
                </Button>
              </div>
            </section>

            {/* Timeline */}
            <section className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground">Timeline</h3>
              <ol className="mt-3 space-y-3">
                {detail?.timeline.map((event) => {
                  const config = TIMELINE_ICON[event.type];
                  const Icon = config.icon;
                  return (
                    <li key={event.id} className="flex gap-3">
                      <span
                        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${config.tone}`}
                      >
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          {event.label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {event.description}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground/80">
                          {formatDateTimeIST(event.at)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Footer links */}
            <div className="flex flex-wrap items-center gap-2 pb-1 text-xs">
              <Link
                href={`/booking/${booking.reference}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                Guest confirmation page
              </Link>
              <a
                href={`/api/admin/listings/${booking.listing.id}/ical`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <FileDown className="size-3.5" aria-hidden />
                Export listing .ics
              </a>
            </div>
          </div>
        )}
      </div>

      {booking ? (
        <Dialog
          open={cancelOpen}
          onOpenChange={(next) => !cancelling && setCancelOpen(next)}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Cancel booking {booking.reference}?</DialogTitle>
              <DialogDescription>
                The stay dates are released immediately and the guest receives a
                cancellation email. This can&apos;t be undone.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submitCancel} className="space-y-4" noValidate>
              <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {policy?.label} policy:
                </span>{" "}
                {policy?.summary}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cancel-reason">Reason for cancellation</Label>
                <Textarea
                  id="cancel-reason"
                  value={cancelReason}
                  onChange={(event) => {
                    setCancelReason(event.target.value);
                    setCancelError(null);
                  }}
                  placeholder="Guest requested a date change by phone…"
                  rows={3}
                  maxLength={300}
                  aria-invalid={Boolean(cancelError)}
                />
                {cancelError ? (
                  <p className="text-xs text-destructive">{cancelError}</p>
                ) : null}
              </div>
              {booking.paymentStatus === "PAID" ? (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3">
                  <Checkbox
                    checked={cancelRefund}
                    onCheckedChange={(checked) => setCancelRefund(checked === true)}
                    className="mt-0.5"
                  />
                  <span className="text-sm">
                    <span className="block font-medium text-foreground">
                      Mark payment as refunded (100%)
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Refunds are recorded as intent only and must be processed
                      manually. Unchecked keeps the payment as paid.
                    </span>
                  </span>
                </label>
              ) : null}
              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCancelOpen(false)}
                  disabled={cancelling}
                >
                  Keep booking
                </Button>
                <Button type="submit" variant="destructive" disabled={cancelling}>
                  {cancelling ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <XCircle className="size-4" aria-hidden />
                  )}
                  Cancel booking
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
