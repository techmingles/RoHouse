import {
  CANCELLATION_POLICIES,
  DEFAULT_SERVICE_FEE_PCT,
  DEFAULT_TAX_PCT,
} from "@/lib/constants";
import { SUPPORT_EMAIL } from "@/lib/ai/faq";

/**
 * Static RoHouse FAQ knowledge injected into the assistant system prompt.
 * Dynamic values (service fee %, GST %) are pulled from workspace settings.
 */
export function buildKnowledgeBase(fees?: {
  serviceFeePct?: number;
  taxPct?: number;
}): string {
  const serviceFeePct = fees?.serviceFeePct ?? DEFAULT_SERVICE_FEE_PCT;
  const taxPct = fees?.taxPct ?? DEFAULT_TAX_PCT;
  const gstLine =
    taxPct > 0
      ? `Service fee is ${serviceFeePct}% and GST is ${taxPct}%.`
      : `Service fee is ${serviceFeePct}% and GST is currently ${taxPct}%.`;

  return [
    "STATIC FAQ KNOWLEDGE",
    "- How booking works: Pick dates and guests on a listing page, enter guest details (email and 10-digit +91 mobile), accept the cancellation policy, and pay securely. Dates are held for 15 minutes while payment completes.",
    "- Payment methods: UPI, debit/credit cards, and netbanking via Razorpay. All amounts are charged in Indian Rupees (INR, ₹).",
    `- Fees & tax: ${gstLine} Exact totals for any stay always come from the quotePrice tool.`,
    "- ID proof at check-in: Guests must carry a valid government-issued photo ID (Aadhaar, Passport, Driving Licence, or Voter ID).",
    "- Standard timings: Default check-in is after 1:00 PM IST and check-out is before 11:00 AM IST. Individual listings may differ — check getListing or lookupBooking.",
    `- Cancellation policies: Flexible — ${CANCELLATION_POLICIES.FLEXIBLE.summary} Moderate — ${CANCELLATION_POLICIES.MODERATE.summary} Strict — ${CANCELLATION_POLICIES.STRICT.summary}`,
    "- Unavailable dates: Suggest checking nearby available dates returned by checkAvailability or browsing /search for similar stays.",
    `- Support contact: ${SUPPORT_EMAIL} (also remind guests they can manage their booking at /trips/lookup).`,
    '- If a question cannot be answered from tools or this knowledge base, reply: "I don\'t have that information — please check your booking page or contact support."',
  ].join("\n");
}
