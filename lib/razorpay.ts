import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Razorpay primitives: HMAC signatures, Orders API, webhook parsing.
 *
 * When `.env.local` still has placeholder keys (`rzp_test_replace_me` /
 * `replace_me`) the app runs a built-in simulated checkout with the same
 * HMAC verification path, so Flow A works end to end without live test keys.
 * Add real Razorpay test keys and the real Checkout + Orders API take over.
 */

export const MOCK_KEY_ID = "rzp_test_mock_rohouse";
export const MOCK_KEY_SECRET = "rohouse_mock_key_secret";
export const MOCK_WEBHOOK_SECRET = "rohouse_mock_webhook_secret";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

function cleanEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  if (!value) return null;
  if (value.includes("replace_me")) return null;
  if (value === "replace-with-a-random-cron-secret") return null;
  return value;
}

export type RazorpaySettings = {
  mock: boolean;
  keyId: string;
  keySecret: string;
  /** Null in real mode when no webhook secret is configured (webhooks rejected). */
  webhookSecret: string | null;
};

export function getRazorpaySettings(): RazorpaySettings {
  const provider = (process.env.PAYMENT_PROVIDER ?? "razorpay").trim().toLowerCase();
  const configuredKeyId =
    cleanEnv("RAZORPAY_KEY_ID") ?? cleanEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID");
  const configuredKeySecret = cleanEnv("RAZORPAY_KEY_SECRET");
  const configuredWebhookSecret = cleanEnv("RAZORPAY_WEBHOOK_SECRET");

  const mock =
    provider !== "razorpay" || !configuredKeyId || !configuredKeySecret;

  if (mock) {
    return {
      mock: true,
      keyId: MOCK_KEY_ID,
      keySecret: configuredKeySecret ?? MOCK_KEY_SECRET,
      webhookSecret: configuredWebhookSecret ?? MOCK_WEBHOOK_SECRET,
    };
  }

  return {
    mock: false,
    keyId: configuredKeyId,
    keySecret: configuredKeySecret,
    webhookSecret: configuredWebhookSecret,
  };
}

function timingSafeHexEqual(expectedHex: string, providedHex: string): boolean {
  const expected = Buffer.from(expectedHex.toLowerCase(), "utf8");
  const provided = Buffer.from(providedHex.trim().toLowerCase(), "utf8");
  if (expected.length !== provided.length || expected.length === 0) return false;
  return timingSafeEqual(expected, provided);
}

/** HMAC SHA256 of `order_id|payment_id` with the key secret (Razorpay Checkout signature). */
export function signPayment(params: {
  orderId: string;
  paymentId: string;
  keySecret: string;
}): string {
  return createHmac("sha256", params.keySecret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");
}

export function verifyPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!params.orderId || !params.paymentId || !params.signature) return false;
  const expected = signPayment({
    orderId: params.orderId,
    paymentId: params.paymentId,
    keySecret: params.keySecret,
  });
  return timingSafeHexEqual(expected, params.signature);
}

/** HMAC SHA256 of the raw webhook request body with the webhook secret. */
export function signWebhook(rawBody: string, webhookSecret: string): string {
  return createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null | undefined,
  webhookSecret: string | null,
): boolean {
  if (!signature || !webhookSecret) return false;
  const expected = signWebhook(rawBody, webhookSecret);
  return timingSafeHexEqual(expected, signature);
}

export class RazorpayRequestError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "RazorpayRequestError";
    this.status = status;
  }
}

/**
 * Create a Razorpay Order (amount in integer paise, currency INR).
 * Uses the Orders API directly — no SDK state, easy to mock in tests.
 */
export async function createRazorpayOrder(params: {
  amountPaise: number;
  currency: "INR";
  receipt: string;
  keyId: string;
  keySecret: string;
  notes?: Record<string, string>;
}): Promise<{ orderId: string }> {
  const auth = Buffer.from(`${params.keyId}:${params.keySecret}`).toString("base64");
  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: params.currency,
        receipt: params.receipt,
        notes: params.notes ?? {},
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new RazorpayRequestError("Could not reach the payment gateway.");
  }

  if (!response.ok) {
    throw new RazorpayRequestError(
      `Payment gateway rejected the order (HTTP ${response.status}).`,
    );
  }

  const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || typeof body.id !== "string" || body.id.length === 0) {
    throw new RazorpayRequestError("Payment gateway returned an unexpected response.");
  }
  return { orderId: body.id };
}

export function buildMockOrderId(): string {
  return `order_test_${randomBytes(8).toString("hex")}`;
}

export function buildMockPaymentId(): string {
  return `pay_test_${randomBytes(8).toString("hex")}`;
}

export type RazorpayWebhookPayment = {
  id: string;
  orderId: string | null;
  amountPaise: number;
  currency: string;
  status: string;
  errorCode?: string;
  errorDescription?: string;
};

export type RazorpayWebhookRefund = {
  id: string;
  paymentId: string | null;
  orderId: string | null;
  amountPaise: number;
  status?: string;
};

export type RazorpayWebhookEvent = {
  eventId: string;
  eventType: string;
  payment?: RazorpayWebhookPayment;
  refund?: RazorpayWebhookRefund;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
}

/**
 * Normalize a Razorpay webhook body into the fields the handler needs.
 * Event id resolution: body.id → x-razorpay-event-id header → sha256(rawBody).
 */
export function parseWebhookEvent(
  rawBody: string,
  eventIdHeader?: string | null,
): RazorpayWebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const body = asRecord(parsed);
  if (!body) return null;
  const eventType = asString(body.event);
  if (!eventType) return null;

  const payload = asRecord(body.payload);
  const paymentEntity = asRecord(asRecord(payload?.payment)?.entity);
  const refundEntity = asRecord(asRecord(payload?.refund)?.entity);

  let payment: RazorpayWebhookPayment | undefined;
  if (paymentEntity) {
    const error = asRecord(paymentEntity.error);
    payment = {
      id: asString(paymentEntity.id) ?? "",
      orderId: asString(paymentEntity.order_id),
      amountPaise: asInt(paymentEntity.amount),
      currency: asString(paymentEntity.currency) ?? "INR",
      status: asString(paymentEntity.status) ?? "",
      ...(asString(error?.code) ? { errorCode: String(error?.code) } : {}),
      ...(asString(error?.description)
        ? { errorDescription: String(error?.description) }
        : {}),
    };
  }

  let refund: RazorpayWebhookRefund | undefined;
  if (refundEntity) {
    refund = {
      id: asString(refundEntity.id) ?? "",
      paymentId: asString(refundEntity.payment_id),
      orderId:
        asString(refundEntity.order_id) ??
        asString(paymentEntity?.order_id) ??
        null,
      amountPaise: asInt(refundEntity.amount),
      ...(asString(refundEntity.status)
        ? { status: String(refundEntity.status) }
        : {}),
    };
  }

  const eventId =
    asString(body.id) ??
    (eventIdHeader && eventIdHeader.trim() ? eventIdHeader.trim() : null) ??
    createHash("sha256").update(rawBody).digest("hex").slice(0, 40);

  return { eventId, eventType, payment, refund };
}
