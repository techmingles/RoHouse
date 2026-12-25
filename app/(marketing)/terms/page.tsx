import type { Metadata } from "next";
import Link from "next/link";
import {
  InfoContact,
  InfoPage,
  InfoSection,
  infoLinkClass,
} from "@/components/marketing/info-page";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms of service",
  description:
    "Terms of service for using RoHouse: bookings, prices in INR, 15-minute holds, payments, cancellations, guest responsibilities and acceptable use.",
  path: "/terms",
});

const UPDATED = "25 December 2026";

export default function TermsPage() {
  return (
    <InfoPage
      eyebrow="Terms of service"
      title="Terms of service"
      lede="These terms apply when you use RoHouse to discover a stay, make a booking or manage a property. By using the service, you agree to them."
      updated={UPDATED}
    >
      <InfoSection title="The service we provide">
        <p>
          RoHouse is an India-first short-term rental marketplace. We provide the
          website, booking engine, payment flow and property manager console that
          connect guests with stays listed by property managers and hosts. The details
          of each stay — photos, amenities, house rules, pricing and cancellation policy
          — are provided and maintained by the property manager.
        </p>
        <p>RoHouse does not itself own or operate the stays listed on the platform.</p>
      </InfoSection>

      <InfoSection title="Bookings and pricing">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            All prices are shown in Indian Rupees (INR) with Indian digit grouping.
          </li>
          <li>
            The total shown before payment itemises the nightly rate, any long-stay
            discount, extra-guest fee, cleaning fee, service fee (12% by default,
            configurable by the workspace) and applicable tax.
          </li>
          <li>
            Reservations are confirmed only after payment has been verified. The
            checkout quote is recalculated on the server before payment is accepted.
          </li>
          <li>
            An unpaid booking holds your dates for 15 minutes. If payment isn&apos;t
            completed in time, the hold expires and the dates may be booked by someone
            else.
          </li>
          <li>
            Keep your booking reference (like RH-7F3K9Q) and booking email safe —
            together they let you view and manage the booking on the Trips lookup page.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="Payments and refunds">
        <p>
          Payments are processed by Razorpay using UPI, debit or credit cards, or
          netbanking. In a demo or test environment without live Razorpay keys, a
          built-in simulated checkout may be used instead. RoHouse does not store your
          full card or UPI credentials.
        </p>
        <p>
          Refunds depend on the cancellation policy that applies to your stay. Eligible
          refunds are returned to the original payment method; processing times depend
          on the payment partner and your bank.
        </p>
      </InfoSection>

      <InfoSection title="Cancellations">
        <p>
          Every stay uses a Flexible, Moderate or Strict cancellation policy, shown on
          the stay page and again at checkout. Windows are measured in IST from the
          stay&apos;s check-in time, and online cancellation closes once check-in has
          begun. See{" "}
          <Link href="/cancellation-policies" className={infoLinkClass}>
            cancellation policies
          </Link>{" "}
          for full details.
        </p>
      </InfoSection>

      <InfoSection title="Guest responsibilities">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Provide accurate guest details and use a valid email address and mobile
            number.
          </li>
          <li>
            Present a valid government-issued photo ID (Aadhaar, passport, driving
            licence or voter ID) for guests at check-in.
          </li>
          <li>
            Follow the stay&apos;s house rules and don&apos;t exceed the booked guest
            count.
          </li>
          <li>
            Do not use a stay for unlawful activity, and take reasonable care of the
            property.
          </li>
        </ul>
        <p>
          A property manager may refuse check-in where valid ID isn&apos;t provided, the
          guest count exceeds the booking, or house rules are breached.
        </p>
      </InfoSection>

      <InfoSection title="Property managers and hosts">
        <p>
          Property managers and hosts must have the right to list each stay, keep
          calendars, availability and pricing accurate, and comply with applicable tax
          and local regulations. Listings only appear publicly once published. RoHouse
          may unpublish listings that are inaccurate or breach these terms.
        </p>
      </InfoSection>

      <InfoSection title="Ask RoHouse assistant">
        <p>
          Ask RoHouse provides automated, read-only answers based on live listing,
          pricing, policy and (after verifying your reference and email) booking data.
          It cannot create, change or cancel bookings or take payments, and it may
          occasionally be inaccurate or unavailable. Always check important details such
          as prices and cancellation windows on the listing or booking page before you
          rely on them.
        </p>
      </InfoSection>

      <InfoSection title="Acceptable use">
        <p>
          Don&apos;t misuse the service: no scraping, automated abuse, attempts to
          bypass rate limits or security controls, or interference with other guests,
          property managers or the platform. We may suspend access or cancel bookings
          that breach these terms.
        </p>
      </InfoSection>

      <InfoSection title="Governing law">
        <p>
          These terms are governed by the laws of India. If you&apos;re a consumer,
          these terms don&apos;t affect any rights you have under applicable Indian
          consumer protection law.
        </p>
      </InfoSection>

      <InfoContact>
        <p className="text-sm text-muted-foreground">
          See also our{" "}
          <Link href="/privacy" className={infoLinkClass}>
            privacy policy
          </Link>{" "}
          and{" "}
          <Link href="/cancellation-policies" className={infoLinkClass}>
            cancellation policies
          </Link>
          .
        </p>
      </InfoContact>
    </InfoPage>
  );
}
