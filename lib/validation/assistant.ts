import { z } from "zod";
import { BOOKING_REFERENCE_RE } from "@/lib/validation/bookings";

export const ASSISTANT_MAX_MESSAGE_LENGTH = 600;

export const assistantPageValues = [
  "home",
  "search",
  "listing",
  "checkout",
  "confirmation",
  "lookup",
  "other",
] as const;

export type AssistantPage = (typeof assistantPageValues)[number];

export const assistantContextSchema = z.object({
  page: z.enum(assistantPageValues).optional(),
  listingSlug: z
    .string()
    .trim()
    .max(160)
    .regex(/^[a-z0-9-]+$/i, "Invalid listing slug.")
    .nullable()
    .optional(),
  bookingReference: z
    .string()
    .trim()
    .toUpperCase()
    .refine((value) => value === "" || BOOKING_REFERENCE_RE.test(value), {
      message: "Invalid booking reference.",
    })
    .transform((value) => (value === "" ? undefined : value))
    .nullable()
    .optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .refine((value) => value === "" || z.email().safeParse(value).success, {
      message: "Enter a valid email address.",
    })
    .transform((value) => (value === "" ? undefined : value))
    .nullable()
    .optional(),
});

export type AssistantContextInput = z.infer<typeof assistantContextSchema>;

export const assistantChatRequestSchema = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  message: z
    .string()
    .trim()
    .min(1, "Type a question to get started.")
    .max(
      ASSISTANT_MAX_MESSAGE_LENGTH,
      `Keep your message under ${ASSISTANT_MAX_MESSAGE_LENGTH} characters.`,
    ),
  context: assistantContextSchema.optional(),
});

export type AssistantChatRequest = z.infer<typeof assistantChatRequestSchema>;

export type AssistantLink = {
  label: string;
  href: string;
};

export type AssistantErrorCode = "ASSISTANT_UNAVAILABLE" | "RATE_LIMITED" | "INTERNAL";

export type AssistantSseEvent =
  | { event: "token"; data: { text: string } }
  | { event: "tool"; data: { name: string } }
  | {
      event: "done";
      data: {
        conversationId: string;
        links: AssistantLink[];
        sources: string[];
        needsEmailFor?: string;
      };
    }
  | {
      event: "error";
      data: { code: AssistantErrorCode; message: string };
    };

/** Allow only relative internal app routes (blocks javascript:, https://, //evil.com). */
export function isSafeInternalHref(href: string): boolean {
  if (!href || typeof href !== "string") return false;
  const trimmed = href.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  if (trimmed.includes("\\") || /[\u0000-\u001f]/.test(trimmed)) return false;
  return true;
}

const BOOKING_REF_IN_TEXT_RE = /\b(RH-[A-Z0-9]{6})\b/i;

/** Extract the first booking reference (normalized uppercase) from free text. */
export function extractBookingReference(text: string): string | null {
  const match = BOOKING_REF_IN_TEXT_RE.exec(text);
  return match?.[1] ? match[1].toUpperCase() : null;
}

const EMAIL_IN_TEXT_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

/** Extract the first email address from free text (lowercased), or null. */
export function extractEmailFromText(text: string): string | null {
  const match = EMAIL_IN_TEXT_RE.exec(text);
  return match?.[0] ? match[0].toLowerCase() : null;
}
