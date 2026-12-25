import type { Metadata } from "next";
import Link from "next/link";
import {
  InfoContact,
  InfoLinkGrid,
  InfoPage,
  InfoSection,
  infoLinkClass,
} from "@/components/marketing/info-page";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "How it works",
  description:
    "How searching, live availability, transparent ₹ pricing, 15-minute holds and secure payments work on RoHouse — for guests and property managers.",
  path: "/how-it-works",
});

const GUEST_STEPS = [
  {
    title: "Find a stay",
    body: "Search by destination, dates and guests, then narrow results by price, property type, amenities and sort order. Our launch cities are Goa, Mumbai, Jaipur and Manali.",
  },
  {
    title: "Check live availability",
    body: "Pick dates on the availability calendar. Booked dates, host blocks, minimum-stay rules and seasonal price overrides are reflected before you reserve.",
  },
  {
    title: "See the full price",
    body: "The price panel itemises the nightly rate, long-stay discounts, extra-guest fee, cleaning fee, service fee and tax before you commit.",
  },
  {
    title: "Reserve with a 15-minute hold",
    body: "Enter the lead guest's name, email and phone number. Your dates are held for 15 minutes while you pay — you won't be charged until payment is completed.",
  },
  {
    title: "Pay securely",
    body: "Pay with UPI, debit or credit card, or netbanking through Razorpay. In environments without Razorpay keys, a built-in simulated checkout is used for testing.",
  },
  {
    title: "Get instant confirmation",
    body: "Once payment is verified, your booking is confirmed with a reference like RH-7F3K9Q. Your booking page shows check-in and check-out times in IST, the address, an .ics calendar download and cancellation options.",
  },
];

const PRICE_INCLUDES = [
  "The nightly rate for every night of your stay, including date-specific seasonal overrides.",
  "Weekly and monthly long-stay discounts when your dates qualify.",
  "Any extra-guest fee for guests above the stay's included guest count.",
  "The cleaning fee set for the stay.",
  "The service fee (12% by default, configurable by the workspace) and applicable tax (0% by default).",
];

const MANAGER_TOOLS = [
  "Dashboard with revenue, bookings and occupancy KPIs.",
  "Listing wizard with photo uploads, amenities, house rules, pricing and cancellation policy.",
  "Bookings table with details and manual bookings taken by the property manager.",
  "Calendar for blocking dates and adding seasonal nightly price overrides.",
  "Guest directory and workspace settings for fees, tax, GSTIN and default policy.",
  "Assistant conversation logs for quality review.",
];

export default function HowItWorksPage() {
  return (
    <InfoPage
      eyebrow="How it works"
      title="From search to check-in"
      lede="RoHouse is built around three promises: verified stays, honest ₹ pricing and live availability. Here is how a booking comes together — and what property managers get behind the scenes."
    >
      <InfoSection title="Booking a stay as a guest">
        <ol className="flex flex-col gap-4">
          {GUEST_STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {index + 1}
              </span>
              <div>
                <p className="font-medium text-foreground">{step.title}</p>
                <p className="mt-0.5">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p>
          Ready to look around?{" "}
          <Link href="/search" className={infoLinkClass}>
            Search stays
          </Link>{" "}
          or{" "}
          <Link href="/help" className={infoLinkClass}>
            read the help centre
          </Link>
          .
        </p>
      </InfoSection>

      <InfoSection title="What's included in every price">
        <ul className="list-disc space-y-1.5 pl-5">
          {PRICE_INCLUDES.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>
          All amounts are in Indian Rupees (INR). The total shown on the stay page is a
          live quote — the server recalculates it again when you open checkout and
          before payment is accepted. Nothing is hidden until the last step.
        </p>
      </InfoSection>

      <InfoSection title="Managing your booking">
        <p>
          Use your booking reference and the email you booked with on the{" "}
          <Link href="/trips/lookup" className={infoLinkClass}>
            Trips lookup page
          </Link>
          . From your booking page you can check the status, complete a pending payment,
          cancel under the stay&apos;s policy, see whether a refund is due, and download
          an .ics file for your calendar.
        </p>
        <p>
          The Ask RoHouse assistant can answer questions about a booking once your
          reference and email match, and can explain prices and cancellation policies.
          It is read-only — it never creates, changes or cancels a booking.
        </p>
      </InfoSection>

      <InfoSection title="For property managers">
        <p>
          Property managers and hosts run their stays from the manager console at{" "}
          <Link href="/admin/login" className={infoLinkClass}>
            /admin/login
          </Link>
          . Access is limited to ADMIN and MANAGER accounts. Listings stay as drafts
          while you build them and only appear on the public site once published.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          {MANAGER_TOOLS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>
          The console uses the same pricing and availability rules as the guest site, so
          quotes and bookings stay consistent on both sides.
        </p>
      </InfoSection>

      <InfoSection title="Holds, cancellations and policies">
        <p>
          Checkout holds your dates for 15 minutes while you pay. Every stay uses one of
          three cancellation policies — Flexible, Moderate or Strict — shown on the stay
          page and again before you pay. The timing is always measured in IST against
          the stay&apos;s check-in time.
        </p>
        <p>
          <Link href="/cancellation-policies" className={infoLinkClass}>
            Read the full cancellation policies
          </Link>{" "}
          for the exact refund windows.
        </p>
      </InfoSection>

      <InfoContact>
        <InfoLinkGrid
          links={[
            {
              href: "/trips/lookup",
              label: "Find my booking",
              description: "Look up a trip with your reference and booking email.",
            },
            {
              href: "/cancellation-policies",
              label: "Cancellation policies",
              description: "Flexible, Moderate and Strict refund windows explained.",
            },
            {
              href: "/about",
              label: "About RoHouse",
              description: "Our launch cities, principles and AI guardrails.",
            },
            {
              href: "/help",
              label: "Help centre",
              description: "Answers to common booking and payment questions.",
            },
          ]}
        />
      </InfoContact>
    </InfoPage>
  );
}
