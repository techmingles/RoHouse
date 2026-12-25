import type { AssistantPage } from "@/lib/validation/assistant";

/** Client-safe static FAQ items & contextual chips for "Ask RoHouse". */

export const SUPPORT_EMAIL = "support@rohouse.in";

/** Shown when the model is disabled, offline, or unreachable. */
export const ASSISTANT_FALLBACK_MESSAGE =
  "Assistant is taking a break. View your booking or email support@rohouse.in.";

export type AssistantFaqItem = {
  question: string;
  answer: string;
};

export const FALLBACK_FAQ_ITEMS: readonly AssistantFaqItem[] = [
  {
    question: "How do I check my booking?",
    answer:
      "Use your booking reference (like RH-7F3K9Q) and the email you booked with on the Trips lookup page.",
  },
  {
    question: "What payment methods do you accept?",
    answer:
      "We accept UPI, debit/credit cards, and netbanking through Razorpay. All prices are in INR (₹).",
  },
  {
    question: "When are check-in and check-out?",
    answer:
      "Standard check-in is after 1:00 PM IST and check-out is before 11:00 AM IST. Individual stays may vary — check your booking page.",
  },
  {
    question: "What ID proof is needed?",
    answer:
      "Guests need a valid government-issued photo ID (Aadhaar, Passport, Driving Licence, or Voter ID) at check-in.",
  },
];

export const TOOL_STATUS_LABELS: Record<string, string> = {
  lookupBooking: "Checking your booking…",
  getListing: "Looking up stay details…",
  searchListings: "Searching available stays…",
  checkAvailability: "Checking availability…",
  quotePrice: "Calculating exact price…",
  getCancellationPolicy: "Checking cancellation policy…",
};

/** Context-aware suggestion chips matching dev/05-ui-design-system.md §10. */
export function getSuggestedChips(page: AssistantPage): string[] {
  switch (page) {
    case "listing":
      return [
        "Is it free 12–17 Jun?",
        "What's the cancellation policy?",
        "Is parking available?",
      ];
    case "confirmation":
      return ["When can I check in?", "How do I cancel?"];
    case "lookup":
      return ["What's the status of my booking?", "How do I cancel?"];
    default:
      return [
        "Find a stay in Goa for 2",
        "What's the cancellation policy?",
        "What payment methods do you accept?",
      ];
  }
}

/** Derive lightweight page context from the current public pathname. */
export function deriveAssistantContext(pathname: string): {
  page: AssistantPage;
  listingSlug?: string;
  bookingReference?: string;
} {
  if (pathname === "/") return { page: "home" };
  if (pathname === "/search") return { page: "search" };
  if (pathname.startsWith("/trips/lookup")) return { page: "lookup" };
  if (pathname.startsWith("/book/")) return { page: "checkout" };

  const listingMatch = /^\/listings\/([^/?#]+)/.exec(pathname);
  if (listingMatch?.[1]) {
    try {
      return { page: "listing", listingSlug: decodeURIComponent(listingMatch[1]) };
    } catch {
      return { page: "listing" };
    }
  }

  const bookingMatch = /^\/booking\/(RH-[A-Z0-9]{6})/i.exec(pathname);
  if (bookingMatch?.[1]) {
    return { page: "confirmation", bookingReference: bookingMatch[1].toUpperCase() };
  }

  return { page: "other" };
}
