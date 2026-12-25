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
  title: "Privacy policy",
  description:
    "How RoHouse collects, uses and protects your personal data for bookings, payments, the property manager console and the Ask RoHouse assistant.",
  path: "/privacy",
});

const UPDATED = "25 December 2026";

export default function PrivacyPage() {
  return (
    <InfoPage
      eyebrow="Privacy"
      title="Privacy policy"
      lede="This policy explains what personal data RoHouse collects when you search for a stay, make a booking or use the manager console, and how that data is used."
      updated={UPDATED}
    >
      <InfoSection title="What we collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="font-medium text-foreground">Booking details:</strong>{" "}
            the lead guest&apos;s name, email address, phone number and any optional
            notes, along with the stay, dates and guest counts you choose.
          </li>
          <li>
            <strong className="font-medium text-foreground">Booking records:</strong>{" "}
            your booking reference, status, price breakdown and cancellation outcome.
            Payments are processed by Razorpay — we receive the payment reference and
            status, not your full card or UPI credentials.
          </li>
          <li>
            <strong className="font-medium text-foreground">Manager accounts:</strong>{" "}
            for ADMIN and MANAGER users, your name, email address, hashed password and
            role.
          </li>
          <li>
            <strong className="font-medium text-foreground">
              Assistant conversations:
            </strong>{" "}
            messages you send to Ask RoHouse, linked to a session cookie and stored so
            the team can review answer quality.
          </li>
          <li>
            <strong className="font-medium text-foreground">Operational logs:</strong>{" "}
            administrative audit records such as listing and booking changes made in the
            manager console.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="How we use it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Confirm and manage your booking, including holds, payment status and
            cancellation.
          </li>
          <li>
            Send booking confirmations and updates when email delivery is configured.
          </li>
          <li>Prevent double bookings, abuse and fraudulent payments.</li>
          <li>Respond to support requests and resolve refund queries.</li>
          <li>
            Give property managers the booking details they need to host your stay.
          </li>
          <li>
            Answer questions through the Ask RoHouse assistant using live listing,
            pricing and policy data.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="Cookies and sessions">
        <p>
          RoHouse uses essential cookies only. Signed-in managers receive an
          authentication session cookie, and the Ask RoHouse widget uses a session
          cookie to keep track of a conversation. We don&apos;t use advertising or
          third-party tracking cookies.
        </p>
      </InfoSection>

      <InfoSection title="When data is shared">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="font-medium text-foreground">Payments:</strong> Razorpay
            processes payments and receives the information needed to complete your
            transaction.
          </li>
          <li>
            <strong className="font-medium text-foreground">Property managers:</strong>{" "}
            the manager of your stay can see the guest details and booking information
            needed to prepare for and host your visit.
          </li>
          <li>
            <strong className="font-medium text-foreground">Email delivery:</strong> the
            configured email provider receives your email address to send booking
            confirmations and updates.
          </li>
        </ul>
        <p>We do not sell your personal data.</p>
      </InfoSection>

      <InfoSection title="The Ask RoHouse assistant">
        <p>
          Ask RoHouse is powered by a self-hosted language model and read-only tools. It
          runs on our own infrastructure rather than a third-party AI service. Booking
          lookups only return details when the reference and booking email both match,
          and sensitive fields are kept out of tool arguments and logs.
        </p>
        <p>
          Please don&apos;t type card numbers, passwords, PINs, government ID numbers or
          other sensitive information into the chat. Conversations are stored for
          quality review by the RoHouse team.
        </p>
      </InfoSection>

      <InfoSection title="Retention and security">
        <p>
          We keep booking records for as long as needed to provide the service and meet
          legal or accounting obligations. Manager passwords are hashed, access to the
          admin console is limited to ADMIN and MANAGER roles, and admin routes are
          protected by authentication checks and rate limits.
        </p>
        <p>
          No system is completely secure. If you believe your data has been exposed,
          contact us immediately.
        </p>
      </InfoSection>

      <InfoSection title="Your choices">
        <p>
          You can ask to access, correct or delete the personal data linked to your
          bookings or manager account by emailing{" "}
          <a href="mailto:support@rohouse.in" className={infoLinkClass}>
            support@rohouse.in
          </a>
          . We may need to keep some records where the law requires it, or to resolve
          disputes and enforce our terms.
        </p>
      </InfoSection>

      <InfoSection title="Changes to this policy">
        <p>
          If this policy changes, we&apos;ll update this page and revise the date shown
          at the top. Significant changes will be highlighted where appropriate.
        </p>
      </InfoSection>

      <InfoContact>
        <p className="text-sm text-muted-foreground">
          See also our{" "}
          <Link href="/terms" className={infoLinkClass}>
            terms of service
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
