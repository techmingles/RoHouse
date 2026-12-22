import {
  buildMockOrderId,
  buildMockPaymentId,
  createRazorpayOrder,
  getRazorpaySettings,
  parseWebhookEvent,
  signPayment,
  verifyPaymentSignature,
  verifyWebhookSignature,
  type RazorpayWebhookEvent,
} from "@/lib/razorpay";

/**
 * Payment provider adapter (dev/02-architecture.md §4).
 * Razorpay is the default; when keys are placeholders the built-in mock
 * provider simulates the gateway while keeping the exact same verification
 * path (HMAC SHA256 of `order_id|payment_id`, webhook HMAC of raw body).
 */

export type PaymentOrderInput = {
  bookingId: string;
  amountPaise: number;
  currency: "INR";
  receipt: string;
  notes?: Record<string, string>;
};

export interface PaymentProvider {
  readonly name: "razorpay" | "mock";
  readonly mock: boolean;
  readonly keyId: string;
  createOrder(input: PaymentOrderInput): Promise<{ orderId: string }>;
  verifyCheckoutSignature(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean;
  verifyWebhookSignature(rawBody: string, signature: string | null): boolean;
  parseWebhook(
    rawBody: string,
    eventIdHeader?: string | null,
  ): RazorpayWebhookEvent | null;
}

export function getPaymentProvider(): PaymentProvider {
  const settings = getRazorpaySettings();
  return {
    name: settings.mock ? "mock" : "razorpay",
    mock: settings.mock,
    keyId: settings.keyId,
    async createOrder(input) {
      if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
        throw new RangeError("Order amount must be a positive integer in paise.");
      }
      if (settings.mock) {
        return { orderId: buildMockOrderId() };
      }
      return createRazorpayOrder({
        amountPaise: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        keyId: settings.keyId,
        keySecret: settings.keySecret,
        notes: input.notes,
      });
    },
    verifyCheckoutSignature(input) {
      return verifyPaymentSignature({
        orderId: input.orderId,
        paymentId: input.paymentId,
        signature: input.signature,
        keySecret: settings.keySecret,
      });
    },
    verifyWebhookSignature(rawBody, signature) {
      return verifyWebhookSignature(rawBody, signature, settings.webhookSecret);
    },
    parseWebhook(rawBody, eventIdHeader) {
      return parseWebhookEvent(rawBody, eventIdHeader);
    },
  };
}

/**
 * Test-mode helper: produce the credentials the simulated checkout would hand
 * back to the browser after a successful payment. Returns null in real mode.
 */
export function createMockPaymentSuccess(orderId: string): {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
} | null {
  const settings = getRazorpaySettings();
  if (!settings.mock) return null;
  const paymentId = buildMockPaymentId();
  return {
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signPayment({
      orderId,
      paymentId,
      keySecret: settings.keySecret,
    }),
  };
}

/** True when the built-in simulated checkout should be shown in the browser. */
export function isMockPaymentMode(): boolean {
  return getRazorpaySettings().mock;
}
