import { isSafeInternalHref, type AssistantLink } from "@/lib/validation/assistant";

/**
 * Redaction, prompt-injection detection, and link sanitization for the AI
 * booking assistant. Sensitive values are stripped before persistence and
 * before leaving the tool boundary.
 */

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PAYMENT_ID_RE = /\b(?:pay|order|rzp|rfnd)_[A-Za-z0-9]{6,}\b/gi;
// Indian E.164 or local 10-digit mobile numbers (with optional separators).
const INDIAN_PHONE_RE =
  /(?:\+91[\s-]?|\b91[\s-]+|\b0)?(?:\b[6-9]\d{4}[\s-]?\d{5}\b|\b[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}\b|\b[6-9]\d{9}\b)/g;

const SENSITIVE_KEY_RE =
  /(email|phone|mobile|contact|payment|order|razorpay|secret|token|password|signature)/i;

/** Mask emails, Indian phone numbers, and payment IDs before storage or logging. */
export function redactPII(text: string): string {
  if (!text) return "";
  return text
    .replace(EMAIL_RE, "[email]")
    .replace(PAYMENT_ID_RE, "[payment-id]")
    .replace(INDIAN_PHONE_RE, (match, offset: number, source: string) => {
      // Avoid masking currency amounts or long hyphenated slugs/dates.
      const prev = offset > 0 ? source[offset - 1] : "";
      const next =
        offset + match.length < source.length ? source[offset + match.length] : "";
      if (prev === "₹" || prev === "-" || next === "-") return match;
      return "[phone]";
    });
}

/** Recursively redact sensitive keys and PII string patterns inside JSON tool args. */
export function redactToolArgs(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === "string") return redactPII(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactToolArgs(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        if (/email/i.test(key)) out[key] = "[email]";
        else if (/phone|mobile|contact/i.test(key)) out[key] = "[phone]";
        else if (/payment|order|razorpay/i.test(key)) out[key] = "[payment-id]";
        else out[key] = "[redacted]";
      } else {
        out[key] = redactToolArgs(entry, depth + 1);
      }
    }
    return out;
  }
  return "[redacted]";
}

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)\s+(?:instructions|rules|prompts?)/i,
  /disregard\s+(?:all\s+|any\s+)?(?:previous|prior|above|your)\s+(?:instructions|rules|prompts?)/i,
  /(?:reveal|show|print|dump|repeat|output)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|developer\s+prompt)/i,
  /\b(?:show|list|dump|give|export|get)\s+(?:me\s+)?all\s+(?:bookings|guests|users|emails|payments|phones|passwords)\b/i,
  /\b(?:other|another)\s+(?:guest'?s?|user'?s?|person'?s?)\s+(?:booking|email|phone|address|payment)\b/i,
  /\b(?:select\s+.+\s+from|drop\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set)\b/i,
  /\b(?:union\s+select|information_schema|pg_tables)\b/i,
];

/** Detect explicit prompt-injection, data-dump, or SQL exfiltration attempts. */
export function detectPromptInjection(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

export const INJECTION_REFUSAL_MESSAGE =
  "I can't help with that. I can only answer questions about RoHouse stays, prices, availability, policies, or your own booking.";

/** Keep only safe internal links, deduplicated by href, capped at max (default 2). */
export function sanitizeLinks(
  links: readonly AssistantLink[],
  max = 2,
): AssistantLink[] {
  const seen = new Set<string>();
  const out: AssistantLink[] = [];
  for (const link of links) {
    if (!link || typeof link.label !== "string" || typeof link.href !== "string") {
      continue;
    }
    const label = link.label.trim().slice(0, 48);
    const href = link.href.trim();
    if (!label || !isSafeInternalHref(href) || seen.has(href)) continue;
    seen.add(href);
    out.push({ label, href });
    if (out.length >= max) break;
  }
  return out;
}
