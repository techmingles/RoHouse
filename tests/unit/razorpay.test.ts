import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  MOCK_KEY_ID,
  MOCK_KEY_SECRET,
  MOCK_WEBHOOK_SECRET,
  getRazorpaySettings,
  parseWebhookEvent,
  signPayment,
  signWebhook,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from "@/lib/razorpay";
import {
  createMockPaymentSuccess,
  getPaymentProvider,
  isMockPaymentMode,
} from "@/lib/payments";

const ENV_KEYS = [
  "PAYMENT_PROVIDER",
  "RAZORPAY_KEY_ID",
  "NEXT_PUBLIC_RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
] as const;

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

describe("HMAC payment signatures", () => {
  it("signs order_id|payment_id with HMAC SHA256 hex", () => {
    const signature = signPayment({
      orderId: "order_test_123",
      paymentId: "pay_test_456",
      keySecret: "secret_abc",
    });
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(
      verifyPaymentSignature({
        orderId: "order_test_123",
        paymentId: "pay_test_456",
        signature,
        keySecret: "secret_abc",
      }),
    ).toBe(true);
  });

  it("accepts uppercase hex and rejects tampering or missing fields", () => {
    const signature = signPayment({
      orderId: "order_1",
      paymentId: "pay_1",
      keySecret: "secret",
    });
    expect(
      verifyPaymentSignature({
        orderId: "order_1",
        paymentId: "pay_1",
        signature: signature.toUpperCase(),
        keySecret: "secret",
      }),
    ).toBe(true);
    // Wrong order / payment / secret
    expect(
      verifyPaymentSignature({
        orderId: "order_2",
        paymentId: "pay_1",
        signature,
        keySecret: "secret",
      }),
    ).toBe(false);
    expect(
      verifyPaymentSignature({
        orderId: "order_1",
        paymentId: "pay_1",
        signature,
        keySecret: "other-secret",
      }),
    ).toBe(false);
    expect(
      verifyPaymentSignature({
        orderId: "order_1",
        paymentId: "pay_1",
        signature: "",
        keySecret: "secret",
      }),
    ).toBe(false);
  });

  it("verifies webhook HMAC over the raw body and rejects missing secrets", () => {
    const rawBody = JSON.stringify({ id: "evt_1", event: "payment.captured" });
    const signature = signWebhook(rawBody, "whsec_test");
    expect(verifyWebhookSignature(rawBody, signature, "whsec_test")).toBe(true);
    expect(verifyWebhookSignature(`${rawBody} `, signature, "whsec_test")).toBe(false);
    expect(verifyWebhookSignature(rawBody, signature, "wrong")).toBe(false);
    expect(verifyWebhookSignature(rawBody, signature, null)).toBe(false);
    expect(verifyWebhookSignature(rawBody, null, "whsec_test")).toBe(false);
  });
});

describe("Razorpay settings / mock mode", () => {
  it("falls back to the built-in simulated checkout when keys are missing or placeholders", () => {
    const settings = getRazorpaySettings();
    expect(settings).toEqual({
      mock: true,
      keyId: MOCK_KEY_ID,
      keySecret: MOCK_KEY_SECRET,
      webhookSecret: MOCK_WEBHOOK_SECRET,
    });
    expect(isMockPaymentMode()).toBe(true);

    process.env.RAZORPAY_KEY_ID = "rzp_test_replace_me";
    process.env.RAZORPAY_KEY_SECRET = "replace_me";
    expect(getRazorpaySettings().mock).toBe(true);
  });

  it("switches to real Razorpay mode when key id + secret are configured", () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_real_key";
    process.env.RAZORPAY_KEY_SECRET = "real_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_real";
    expect(getRazorpaySettings()).toEqual({
      mock: false,
      keyId: "rzp_test_real_key",
      keySecret: "real_secret",
      webhookSecret: "whsec_real",
    });
    const provider = getPaymentProvider();
    expect(provider.name).toBe("razorpay");
    expect(provider.mock).toBe(false);
    expect(createMockPaymentSuccess("order_x")).toBeNull();
  });

  it("mock provider signs payments that verify through the shared provider path", async () => {
    const provider = getPaymentProvider();
    expect(provider.name).toBe("mock");
    const order = await provider.createOrder({
      bookingId: "b1",
      amountPaise: 139400,
      currency: "INR",
      receipt: "RH-AB12CD",
    });
    expect(order.orderId).toMatch(/^order_test_[0-9a-f]{16}$/);

    const success = createMockPaymentSuccess(order.orderId);
    expect(success).not.toBeNull();
    if (!success) return;
    expect(
      provider.verifyCheckoutSignature({
        orderId: success.razorpayOrderId,
        paymentId: success.razorpayPaymentId,
        signature: success.razorpaySignature,
      }),
    ).toBe(true);
    expect(
      provider.verifyCheckoutSignature({
        orderId: success.razorpayOrderId,
        paymentId: success.razorpayPaymentId,
        signature: signPayment({
          orderId: success.razorpayOrderId,
          paymentId: success.razorpayPaymentId,
          keySecret: "wrong",
        }),
      }),
    ).toBe(false);
  });

  it("rejects non-integer or non-positive order amounts", async () => {
    const provider = getPaymentProvider();
    await expect(
      provider.createOrder({
        bookingId: "b1",
        amountPaise: 0,
        currency: "INR",
        receipt: "RH-AB12CD",
      }),
    ).rejects.toThrow(RangeError);
    await expect(
      provider.createOrder({
        bookingId: "b1",
        amountPaise: 10.5,
        currency: "INR",
        receipt: "RH-AB12CD",
      }),
    ).rejects.toThrow(RangeError);
  });
});

describe("parseWebhookEvent", () => {
  const capturedBody = JSON.stringify({
    id: "evt_captured_1",
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_abc123",
          order_id: "order_abc123",
          amount: 1394000,
          currency: "INR",
          status: "captured",
        },
      },
    },
  });

  it("parses payment.captured", () => {
    expect(parseWebhookEvent(capturedBody)).toEqual({
      eventId: "evt_captured_1",
      eventType: "payment.captured",
      payment: {
        id: "pay_abc123",
        orderId: "order_abc123",
        amountPaise: 1394000,
        currency: "INR",
        status: "captured",
      },
      refund: undefined,
    });
  });

  it("parses payment.failed including the error code and description", () => {
    const body = JSON.stringify({
      id: "evt_failed_1",
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: "pay_fail1",
            order_id: "order_fail1",
            amount: 500000,
            currency: "INR",
            status: "failed",
            error: { code: "BAD_REQUEST_ERROR", description: "Insufficient funds" },
          },
        },
      },
    });
    const parsed = parseWebhookEvent(body);
    expect(parsed?.eventType).toBe("payment.failed");
    expect(parsed?.payment).toMatchObject({
      id: "pay_fail1",
      orderId: "order_fail1",
      status: "failed",
      errorCode: "BAD_REQUEST_ERROR",
      errorDescription: "Insufficient funds",
    });
  });

  it("parses refund.processed and derives the order id from the payment entity", () => {
    const body = JSON.stringify({
      id: "evt_refund_1",
      event: "refund.processed",
      payload: {
        payment: { entity: { id: "pay_abc123", order_id: "order_abc123" } },
        refund: {
          entity: {
            id: "rfnd_xyz",
            payment_id: "pay_abc123",
            amount: 1394000,
            status: "processed",
          },
        },
      },
    });
    const parsed = parseWebhookEvent(body);
    expect(parsed).toMatchObject({
      eventId: "evt_refund_1",
      eventType: "refund.processed",
      refund: {
        id: "rfnd_xyz",
        paymentId: "pay_abc123",
        orderId: "order_abc123",
        amountPaise: 1394000,
        status: "processed",
      },
    });
  });

  it("falls back to the event id header and then to a body hash", () => {
    const body = JSON.stringify({ event: "payment.captured", payload: {} });
    expect(parseWebhookEvent(body, "evt_header_1")?.eventId).toBe("evt_header_1");
    const expectedHash = createHash("sha256").update(body).digest("hex").slice(0, 40);
    expect(parseWebhookEvent(body)?.eventId).toBe(expectedHash);
    expect(parseWebhookEvent(body, "  ")?.eventId).toBe(expectedHash);
  });

  it("returns null for invalid JSON or missing event type", () => {
    expect(parseWebhookEvent("not json")).toBeNull();
    expect(parseWebhookEvent("[]")).toBeNull();
    expect(parseWebhookEvent(JSON.stringify({ id: "evt_1" }))).toBeNull();
  });
});
