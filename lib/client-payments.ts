/**
 * Browser-side payment helpers shared by checkout and the confirmation page.
 * Mirrors the Razorpay Checkout contract in test mode (real Checkout script)
 * and in the built-in simulated mode (placeholder keys).
 */

import type { CreateBookingResponse } from "@/lib/booking-types";

export type RazorpayHandlerResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  handler: (response: RazorpayHandlerResponse) => void | Promise<void>;
  modal?: { ondismiss?: () => void };
};

type RazorpayInstance = {
  open: () => void;
  on?: (event: string, callback: () => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

/** Load the official Razorpay Checkout script once. */
export function loadRazorpayScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout runs in the browser only."));
  }
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        "script[data-rohouse-razorpay]",
      );
      if (existing) {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => {
          scriptPromise = null;
          reject(new Error("Could not load Razorpay Checkout."));
        });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.dataset.rohouseRazorpay = "true";
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(
          new Error(
            "Could not load Razorpay Checkout. Check your connection and try again.",
          ),
        );
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

export type PaymentResult = { ok: true } | { ok: false; message: string };

/** POST /api/payments/verify with the Checkout signature payload. */
export async function verifyPaymentOnServer(
  reference: string,
  payload: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  },
): Promise<PaymentResult> {
  try {
    const response = await fetch("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingReference: reference, ...payload }),
    });
    const data = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    if (!response.ok) {
      return {
        ok: false,
        message: data?.error?.message ?? "We couldn't verify this payment.",
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: "Network error while verifying your payment. Please try again.",
    };
  }
}

/**
 * Simulated checkout (placeholder Razorpay keys): asks the server stand-in for
 * the signed payload, then runs the exact same /api/payments/verify check.
 */
export async function completeMockPayment(
  reference: string,
  method: "upi" | "card",
): Promise<PaymentResult> {
  let payload: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  };
  try {
    const response = await fetch("/api/payments/mock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingReference: reference, method }),
    });
    const data = (await response.json().catch(() => null)) as
      | {
          razorpayOrderId?: string;
          razorpayPaymentId?: string;
          razorpaySignature?: string;
          error?: { message?: string };
        }
      | null;
    if (
      !response.ok ||
      !data?.razorpayOrderId ||
      !data.razorpayPaymentId ||
      !data.razorpaySignature
    ) {
      return {
        ok: false,
        message:
          data?.error?.message ?? "Simulated payment failed. Please try again.",
      };
    }
    payload = {
      razorpayOrderId: data.razorpayOrderId,
      razorpayPaymentId: data.razorpayPaymentId,
      razorpaySignature: data.razorpaySignature,
    };
  } catch {
    return {
      ok: false,
      message: "Network error while contacting the payment simulator.",
    };
  }
  return verifyPaymentOnServer(reference, payload);
}

/** Open the real Razorpay Checkout (test or live keys) for an existing order. */
export async function launchRazorpayCheckout(params: {
  booking: Pick<
    CreateBookingResponse,
    | "razorpayOrderId"
    | "razorpayKeyId"
    | "amountPaise"
    | "prefill"
    | "bookingReference"
  >;
  description?: string;
  onDismiss?: () => void;
  onPaid: () => void;
  onError: (message: string) => void;
}): Promise<void> {
  try {
    await loadRazorpayScript();
  } catch (error) {
    params.onError(
      error instanceof Error ? error.message : "Could not load Razorpay Checkout.",
    );
    return;
  }
  if (!window.Razorpay) {
    params.onError("Could not load Razorpay Checkout.");
    return;
  }

  const checkout = new window.Razorpay({
    key: params.booking.razorpayKeyId,
    amount: params.booking.amountPaise,
    currency: "INR",
    order_id: params.booking.razorpayOrderId,
    name: "RoHouse",
    description: params.description ?? "Stay booking",
    prefill: params.booking.prefill,
    notes: { bookingReference: params.booking.bookingReference },
    theme: { color: "#c4553b" },
    handler: async (response) => {
      const result = await verifyPaymentOnServer(params.booking.bookingReference, {
        razorpayOrderId: response.razorpay_order_id,
        razorpayPaymentId: response.razorpay_payment_id,
        razorpaySignature: response.razorpay_signature,
      });
      if (result.ok) params.onPaid();
      else params.onError(result.message);
    },
    modal: {
      ondismiss: () => params.onDismiss?.(),
    },
  });
  checkout.on?.("payment.failed", () =>
    params.onError(
      "Payment failed. No money was deducted — try again or choose a different method.",
    ),
  );
  checkout.open();
}
