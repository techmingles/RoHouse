"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  Loader2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { handleAdminError } from "@/components/admin/errors";
import { Button } from "@/components/ui/button";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AdminApiError, adminFetch, fieldErrorsToMap } from "@/lib/admin/client";
import { isValidIsoDate, nightsBetween, normalizeIndianPhone } from "@/lib/utils";

export type ManualBookingListingOption = {
  id: string;
  title: string;
  city: string;
};

type Alternative = {
  checkIn: string;
  checkOut: string;
  nights: number;
  totalPaise: number;
};

function readAlternatives(details: Record<string, unknown>): Alternative[] {
  const raw = details.alternatives;
  if (!Array.isArray(raw)) return [];
  const out: Alternative[] = [];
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

type FormErrors = Record<string, string>;

type ManualBookingDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listings: ManualBookingListingOption[];
  initialListingId?: string;
  initialCheckIn?: string;
  initialCheckOut?: string;
  onCreated: (booking: { id: string; reference: string }) => void;
};

/**
 * Reusable manual-booking dialog (Bookings page + Calendar board). Creates a
 * CONFIRMED + PAID booking with source MANUAL. Server conflicts return the
 * nearest available ranges so the admin can pick one without starting over.
 *
 * The form mounts fresh each time the dialog opens (and for each set of
 * initial dates), so it always starts clean without reset effects.
 */
export function ManualBookingDialog({
  open,
  onOpenChange,
  listings,
  initialListingId,
  initialCheckIn,
  initialCheckOut,
  onCreated,
}: ManualBookingDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ManualBookingForm
          key={`${initialListingId ?? ""}|${initialCheckIn ?? ""}|${initialCheckOut ?? ""}`}
          onOpenChange={onOpenChange}
          listings={listings}
          initialListingId={initialListingId}
          initialCheckIn={initialCheckIn}
          initialCheckOut={initialCheckOut}
          onCreated={onCreated}
        />
      ) : null}
    </Dialog>
  );
}

function ManualBookingForm({
  onOpenChange,
  listings,
  initialListingId,
  initialCheckIn,
  initialCheckOut,
  onCreated,
}: Omit<ManualBookingDialogProps, "open">) {
  const router = useRouter();
  const [listingId, setListingId] = useState(
    () => initialListingId ?? listings[0]?.id ?? "",
  );
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [checkIn, setCheckIn] = useState(initialCheckIn ?? "");
  const [checkOut, setCheckOut] = useState(initialCheckOut ?? "");
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [infants, setInfants] = useState("0");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<{
    message: string;
    description?: string;
  } | null>(null);
  const [alternatives, setAlternatives] = useState<Alternative[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const nights =
    isValidIsoDate(checkIn) && isValidIsoDate(checkOut)
      ? nightsBetween(checkIn, checkOut)
      : NaN;

  function validate(): FormErrors {
    const next: FormErrors = {};
    if (!listingId) next.listingId = "Choose a stay to book.";
    if (guestName.trim().length < 2) next.guestName = "Enter the guest's full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) {
      next.guestEmail = "Enter a valid email address.";
    }
    if (!normalizeIndianPhone(guestPhone)) {
      next.guestPhone = "Enter a valid 10-digit Indian mobile number.";
    }
    if (!isValidIsoDate(checkIn)) next.checkIn = "Pick a check-in date.";
    if (!isValidIsoDate(checkOut)) next.checkOut = "Pick a check-out date.";
    if (
      isValidIsoDate(checkIn) &&
      isValidIsoDate(checkOut) &&
      !(Number.isFinite(nights) && nights > 0)
    ) {
      next.checkOut = "Check-out must be after check-in.";
    }
    const adultsNumber = Number(adults);
    if (!Number.isInteger(adultsNumber) || adultsNumber < 1) {
      next.adults = "At least 1 adult is required.";
    }
    const childrenNumber = Number(children);
    if (!Number.isInteger(childrenNumber) || childrenNumber < 0) {
      next.children = "Children can't be negative.";
    }
    const infantsNumber = Number(infants);
    if (!Number.isInteger(infantsNumber) || infantsNumber < 0) {
      next.infants = "Infants can't be negative.";
    }
    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const clientErrors = validate();
    setErrors(clientErrors);
    setBanner(null);
    setAlternatives([]);
    if (Object.keys(clientErrors).length > 0) {
      setBanner({ message: "Please check the highlighted fields." });
      return;
    }

    setSubmitting(true);
    try {
      const { booking } = await adminFetch<{
        booking: { id: string; reference: string };
      }>("/api/admin/bookings", {
        method: "POST",
        body: {
          listingId,
          guest: {
            name: guestName.trim(),
            email: guestEmail.trim(),
            phone: guestPhone.trim(),
          },
          checkIn,
          checkOut,
          adults: Number(adults),
          children: Number(children),
          infants: Number(infants),
          notes: notes.trim() || undefined,
        },
      });
      toast.success(`Booking ${booking.reference} confirmed.`, {
        description: `${guestName.trim()} · confirmation email sent.`,
      });
      onCreated(booking);
      onOpenChange(false);
    } catch (error) {
      if (error instanceof AdminApiError) {
        const mapped = fieldErrorsToMap(error.fields);
        const fieldErrors: FormErrors = {};
        for (const [path, message] of Object.entries(mapped)) {
          if (path === "guest.name") fieldErrors.guestName = message;
          else if (path === "guest.email") fieldErrors.guestEmail = message;
          else if (path === "guest.phone") fieldErrors.guestPhone = message;
          else if (path) fieldErrors[path] = message;
        }
        setErrors(fieldErrors);
        const description = error.fields
          .map((field) => field.message)
          .slice(0, 2)
          .join(" ");
        setBanner({
          message: error.message,
          description: description || undefined,
        });
        setAlternatives(readAlternatives(error.details));
        handleAdminError(error, router, "/admin/bookings");
      } else {
        setBanner({ message: "Something went wrong. Please try again." });
        toast.error("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DialogContent
      className="max-h-[92vh] overflow-y-auto sm:max-w-xl"
      onEscapeKeyDown={(event) => {
        if (submitting) event.preventDefault();
      }}
      onPointerDownOutside={(event) => {
        if (submitting) event.preventDefault();
      }}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <CalendarPlus className="size-4" aria-hidden />
          </span>
          New manual booking
        </DialogTitle>
        <DialogDescription>
          Creates an immediately confirmed booking with payment recorded as received by
          the RoHouse team. Dates and totals are validated on the server.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {banner ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
              <p className="font-medium">{banner.message}</p>
              {banner.description ? (
                <p className="mt-0.5 text-xs opacity-90">{banner.description}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="manual-listing">Stay</Label>
          <Select value={listingId} onValueChange={setListingId}>
            <SelectTrigger
              id="manual-listing"
              aria-invalid={Boolean(errors.listingId)}
              className="h-10 w-full"
            >
              <SelectValue placeholder="Choose a stay" />
            </SelectTrigger>
            <SelectContent>
              {listings.map((listing) => (
                <SelectItem key={listing.id} value={listing.id}>
                  {listing.title}
                  <span className="text-muted-foreground"> · {listing.city}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.listingId ? (
            <p className="text-xs text-destructive">{errors.listingId}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="manual-guest-name">Guest name</Label>
            <Input
              id="manual-guest-name"
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
              placeholder="Ananya Sharma"
              autoComplete="off"
              aria-invalid={Boolean(errors.guestName)}
              className="h-10"
            />
            {errors.guestName ? (
              <p className="text-xs text-destructive">{errors.guestName}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-guest-email">Email</Label>
            <Input
              id="manual-guest-email"
              type="email"
              value={guestEmail}
              onChange={(event) => setGuestEmail(event.target.value)}
              placeholder="ananya@example.com"
              autoComplete="off"
              aria-invalid={Boolean(errors.guestEmail)}
              className="h-10"
            />
            {errors.guestEmail ? (
              <p className="text-xs text-destructive">{errors.guestEmail}</p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="manual-guest-phone">Mobile number</Label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
              +91
            </span>
            <Input
              id="manual-guest-phone"
              type="tel"
              inputMode="numeric"
              value={guestPhone}
              onChange={(event) => setGuestPhone(event.target.value)}
              placeholder="98765 43210"
              autoComplete="off"
              aria-invalid={Boolean(errors.guestPhone)}
              className="h-10 pl-11"
            />
          </div>
          {errors.guestPhone ? (
            <p className="text-xs text-destructive">{errors.guestPhone}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="manual-check-in">Check-in</Label>
            <Input
              id="manual-check-in"
              type="date"
              value={checkIn}
              max={checkOut || undefined}
              onChange={(event) => {
                setCheckIn(event.target.value);
                setAlternatives([]);
              }}
              aria-invalid={Boolean(errors.checkIn)}
              className="h-10"
            />
            {errors.checkIn ? (
              <p className="text-xs text-destructive">{errors.checkIn}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-check-out">Check-out</Label>
            <Input
              id="manual-check-out"
              type="date"
              value={checkOut}
              min={checkIn || undefined}
              onChange={(event) => {
                setCheckOut(event.target.value);
                setAlternatives([]);
              }}
              aria-invalid={Boolean(errors.checkOut)}
              className="h-10"
            />
            {errors.checkOut ? (
              <p className="text-xs text-destructive">{errors.checkOut}</p>
            ) : null}
          </div>
        </div>

        {Number.isFinite(nights) && nights > 0 ? (
          <p className="text-xs text-muted-foreground">
            {nights} {nights === 1 ? "night" : "nights"} · check-in 1:00 pm, check-out
            11:00 am IST
          </p>
        ) : null}

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="manual-adults">Adults</Label>
            <Input
              id="manual-adults"
              type="number"
              min={1}
              max={50}
              step={1}
              value={adults}
              onChange={(event) => setAdults(event.target.value)}
              aria-invalid={Boolean(errors.adults)}
              className="h-10"
            />
            {errors.adults ? (
              <p className="text-xs text-destructive">{errors.adults}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-children">Children</Label>
            <Input
              id="manual-children"
              type="number"
              min={0}
              max={50}
              step={1}
              value={children}
              onChange={(event) => setChildren(event.target.value)}
              aria-invalid={Boolean(errors.children)}
              className="h-10"
            />
            {errors.children ? (
              <p className="text-xs text-destructive">{errors.children}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-infants">Infants</Label>
            <Input
              id="manual-infants"
              type="number"
              min={0}
              max={20}
              step={1}
              value={infants}
              onChange={(event) => setInfants(event.target.value)}
              aria-invalid={Boolean(errors.infants)}
              className="h-10"
            />
            {errors.infants ? (
              <p className="text-xs text-destructive">{errors.infants}</p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="manual-notes">Notes (optional)</Label>
          <Textarea
            id="manual-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Phone booking, special requests, payment reference…"
            rows={3}
            maxLength={1000}
          />
        </div>

        {alternatives.length > 0 ? (
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium text-warning">
              <Sparkles className="size-4" aria-hidden />
              Nearest available ranges
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Those dates aren&apos;t free. Pick one of these available stays instead:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {alternatives.map((alternative) => (
                <button
                  key={`${alternative.checkIn}-${alternative.checkOut}`}
                  type="button"
                  onClick={() => {
                    setCheckIn(alternative.checkIn);
                    setCheckOut(alternative.checkOut);
                    setAlternatives([]);
                    setBanner(null);
                  }}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="block font-medium text-foreground">
                    {alternative.checkIn} → {alternative.checkOut}
                  </span>
                  <span className="text-muted-foreground">
                    {alternative.nights} {alternative.nights === 1 ? "night" : "nights"}{" "}
                    ·{" "}
                    {new Intl.NumberFormat("en-IN", {
                      style: "currency",
                      currency: "INR",
                      maximumFractionDigits: 0,
                    }).format(alternative.totalPaise / 100)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden />
            )}
            Confirm booking
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
