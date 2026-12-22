"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CalendarPlus,
  CreditCard,
  Loader2,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
import type { BookingConfirmationData } from "@/lib/booking-service";
import { formatDateTimeIST, formatINR } from "@/lib/utils";
import { completeMockPayment, launchRazorpayCheckout } from "@/lib/client-payments";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type BookingActionsProps = {
  booking: Pick<
    BookingConfirmationData,
    "reference" | "status" | "cancellation" | "paymentOpen" | "payment" | "expiresAt"
  >;
  listingTitle: string;
};

/**
 * Interactive actions on the booking confirmation page:
 * - pending bookings can resume payment (real Razorpay Checkout or simulated)
 * - confirmed bookings within policy can self-cancel with confirmation
 * - .ics download + "Look up another booking" links
 */
export function BookingActions({ booking, listingTitle }: BookingActionsProps) {
  const router = useRouter();
  const { reference, status, cancellation, paymentOpen, payment } = booking;

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  const [mockOpen, setMockOpen] = useState(false);
  const [payBusy, setPayBusy] = useState<"upi" | "card" | "checkout" | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  const canPay = status === "PENDING" && paymentOpen && payment !== null;
  const canCancel = status === "CONFIRMED" && cancellation.allowed;

  async function confirmCancel() {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const response = await fetch(`/api/bookings/${reference}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await response.json().catch(() => null)) as {
        refundEligible?: boolean;
        error?: { message?: string };
      } | null;
      if (response.ok) {
        setCancelOpen(false);
        setCancelNotice(
          data?.refundEligible
            ? "Your booking is cancelled. Your refund will be processed to the original payment method."
            : "Your booking is cancelled. Under the cancellation policy for this stay, no refund is due.",
        );
        router.refresh();
        return;
      }
      setCancelError(
        data?.error?.message ?? "We couldn't cancel this booking. Please try again.",
      );
    } catch {
      setCancelError(
        "We couldn't reach RoHouse just now. Check your connection and try again.",
      );
    }
    setCancelling(false);
  }

  function launchRealCheckout() {
    if (!payment || payBusy) return;
    setPayError(null);
    setPayBusy("checkout");
    void launchRazorpayCheckout({
      booking: {
        bookingReference: reference,
        razorpayOrderId: payment.razorpayOrderId,
        razorpayKeyId: payment.razorpayKeyId,
        amountPaise: payment.amountPaise,
        prefill: payment.prefill,
      },
      description: listingTitle,
      onDismiss: () => setPayBusy(null),
      onPaid: () => {
        setPayBusy(null);
        router.refresh();
      },
      onError: (message) => {
        setPayError(message);
        setPayBusy(null);
      },
    });
  }

  async function payWithMock(method: "upi" | "card") {
    if (payBusy) return;
    setPayBusy(method);
    setPayError(null);
    const result = await completeMockPayment(reference, method);
    if (result.ok) {
      setMockOpen(false);
      setPayBusy(null);
      router.refresh();
      return;
    }
    setPayError(result.message);
    setPayBusy(null);
  }

  return (
    <div className="flex flex-col gap-4">
      {canPay && payment && (
        <div className="rounded-xl border border-primary/30 bg-primary-soft p-4 text-left">
          <p className="text-sm font-semibold text-foreground">
            Your dates are held — complete payment to confirm
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {formatINR(payment.amountPaise)} payable
            {booking.expiresAt
              ? ` · hold expires ${formatDateTimeIST(booking.expiresAt)} IST`
              : ""}
          </p>
          {payError && !mockOpen && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive"
            >
              {payError}
            </p>
          )}
          <Button
            type="button"
            className="mt-3 h-11 w-full text-base"
            disabled={payBusy !== null}
            onClick={() => {
              if (payment.mock) setMockOpen(true);
              else launchRealCheckout();
            }}
          >
            {payBusy === "checkout" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Opening checkout…
              </>
            ) : (
              <>
                <CreditCard className="size-4" aria-hidden />
                Complete payment
              </>
            )}
          </Button>
        </div>
      )}

      {status === "PENDING" && !paymentOpen && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-left">
          <p className="flex items-start gap-2 text-sm text-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              This payment hold has expired and the dates have been released. Search for
              the stay again or pick different dates to make a new booking.
            </span>
          </p>
        </div>
      )}

      {cancelNotice && (
        <div
          role="status"
          className="rounded-xl border border-border bg-muted/40 p-4 text-left text-sm text-foreground"
        >
          {cancelNotice}
        </div>
      )}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
        <Button asChild variant="outline" className="h-11 text-base">
          <a
            href={`/api/bookings/${reference}/ics`}
            download={`rohouse-${reference}.ics`}
          >
            <CalendarPlus className="size-4" aria-hidden />
            Add to calendar
          </a>
        </Button>
        <Button asChild className="h-11 text-base">
          <a href="/trips/lookup">Look up another booking</a>
        </Button>
      </div>

      {canCancel && !cancelNotice && (
        <div className="flex flex-col items-center gap-2 border-t border-border pt-4">
          <p className="max-w-md text-center text-xs leading-relaxed text-muted-foreground">
            {cancellation.message}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              setCancelError(null);
              setCancelOpen(true);
            }}
          >
            Cancel booking
          </Button>
        </div>
      )}

      {/* Cancel confirmation dialog */}
      <Dialog
        open={cancelOpen}
        onOpenChange={(open) => {
          if (!cancelling) setCancelOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel booking {reference}?</DialogTitle>
            <DialogDescription>
              {cancellation.refundEligible
                ? `You're within the cancellation window: you'll receive a ${cancellation.refundPct}% refund to your original payment method. This frees the dates for other guests and can't be undone.`
                : "Under this stay's cancellation policy, cancelling now is not refundable. This frees the dates for other guests and can't be undone."}
            </DialogDescription>
          </DialogHeader>
          {cancelError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive"
            >
              {cancelError}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={cancelling}
              onClick={() => setCancelOpen(false)}
            >
              Keep booking
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelling}
              onClick={() => void confirmCancel()}
            >
              {cancelling ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Cancelling…
                </>
              ) : (
                "Yes, cancel booking"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Simulated Razorpay Checkout (placeholder keys only) */}
      <Dialog
        open={mockOpen && canPay}
        onOpenChange={(open) => {
          if (!open && !payBusy) setMockOpen(false);
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          {payment && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CreditCard className="size-4 text-primary" aria-hidden />
                  Razorpay Checkout · test mode
                </DialogTitle>
                <DialogDescription>
                  Booking{" "}
                  <span className="font-medium text-foreground">{reference}</span>
                  {booking.expiresAt
                    ? ` · dates held until ${formatDateTimeIST(booking.expiresAt)} IST`
                    : ""}
                  .
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-xl border border-border bg-muted/40 px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Amount payable
                </p>
                <p className="mt-0.5 text-2xl font-semibold text-foreground tabular-nums">
                  {formatINR(payment.amountPaise)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{listingTitle}</p>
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
                  onClick={() => setMockOpen(false)}
                  className="mt-1 text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
                >
                  I&apos;ll pay later (the hold expires on its own)
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
