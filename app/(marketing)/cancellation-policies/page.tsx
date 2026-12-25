import type { Metadata } from "next";
import Link from "next/link";
import {
  InfoContact,
  InfoLinkGrid,
  InfoPage,
  InfoSection,
  infoLinkClass,
} from "@/components/marketing/info-page";
import { CANCELLATION_POLICIES, type CancellationPolicyKey } from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Cancellation policies",
  description:
    "RoHouse cancellation policies explained: Flexible, Moderate and Strict refund windows, measured in IST from the stay's check-in time, and how refunds work.",
  path: "/cancellation-policies",
});

const POLICY_DETAILS: Record<
  CancellationPolicyKey,
  { window: string; points: string[] }
> = {
  FLEXIBLE: {
    window: "24 hours before check-in",
    points: [
      "Cancel online at any time before check-in.",
      "Full refund when you cancel at least 24 hours before check-in.",
      "Inside 24 hours you can still cancel, but no refund is due.",
    ],
  },
  MODERATE: {
    window: "5 days (120 hours) before check-in",
    points: [
      "Full refund when you cancel at least 5 days (120 hours) before check-in.",
      "50% refund when you cancel between 120 and 48 hours before check-in.",
      "Inside 48 hours you can still cancel, but no refund is due.",
    ],
  },
  STRICT: {
    window: "14 days (336 hours) before check-in",
    points: [
      "Cancel online with a 50% refund up to 14 days (336 hours) before check-in.",
      "Inside 14 days online self-cancellation isn't available — contact support.",
      "No refund is due once the self-cancellation window has closed.",
    ],
  },
};

const POLICY_KEYS: CancellationPolicyKey[] = ["FLEXIBLE", "MODERATE", "STRICT"];

export default function CancellationPoliciesPage() {
  return (
    <InfoPage
      eyebrow="Cancellation policies"
      title="Plans change. Here are the rules."
      lede="Every stay on RoHouse uses one of three cancellation policies. The policy is shown on the stay page and again at checkout before you pay, so you always know where you stand."
    >
      <div className="grid gap-4 md:grid-cols-3">
        {POLICY_KEYS.map((key) => {
          const policy = CANCELLATION_POLICIES[key];
          const details = POLICY_DETAILS[key];
          return (
            <section
              key={key}
              aria-labelledby={`policy-${key}`}
              className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]"
            >
              <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                {policy.label}
              </p>
              <h2 id={`policy-${key}`} className="mt-1 text-xl font-semibold">
                {details.window}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {policy.summary}
              </p>
              <ul className="mt-4 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                {details.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <InfoSection title="How the timing is calculated">
        <p>
          All windows are measured against the stay&apos;s check-in wall-clock time in
          Indian Standard Time (IST) — the check-in time shown on the stay page and on
          your booking (standard check-in is 1:00 PM IST). &ldquo;Before check-in&rdquo;
          means strictly before that moment.
        </p>
        <p>
          Once the check-in time has passed, online cancellation is closed for every
          policy. The strict policy also stops online self-cancellation 14 days before
          check-in.
        </p>
      </InfoSection>

      <InfoSection title="How to cancel a booking">
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>
            Find your booking on the{" "}
            <Link href="/trips/lookup" className={infoLinkClass}>
              Trips lookup page
            </Link>{" "}
            with your reference and booking email.
          </li>
          <li>
            Open the booking and choose the cancellation option if the policy allows it
            at that time.
          </li>
          <li>
            Review the refund amount shown — 0%, 50% or 100% of the total paid — and
            confirm the cancellation.
          </li>
          <li>
            The booking is marked cancelled and the cancellation outcome is recorded on
            the booking.
          </li>
        </ol>
      </InfoSection>

      <InfoSection title="Refunds">
        <p>
          When you cancel, RoHouse records whether a refund is due under the stay&apos;s
          policy. Eligible refunds are returned to the original payment method used at
          checkout. Refund timelines depend on the payment partner and your bank; email{" "}
          <a href="mailto:support@rohouse.in" className={infoLinkClass}>
            support@rohouse.in
          </a>{" "}
          if you need the status of a refund.
        </p>
      </InfoSection>

      <InfoSection title="Pending payments and holds">
        <p>
          An unpaid booking holds your dates for 15 minutes while you complete payment.
          If payment isn&apos;t completed in time, the hold expires and the dates become
          available again — you aren&apos;t charged for an unpaid hold. Once payment is
          verified, the booking is confirmed and its cancellation policy applies.
        </p>
      </InfoSection>

      <InfoSection title="Need an exception?">
        <p>
          If something unexpected has happened, email{" "}
          <a href="mailto:support@rohouse.in" className={infoLinkClass}>
            support@rohouse.in
          </a>{" "}
          with your booking reference. Exceptions are reviewed case by case and are at
          the discretion of RoHouse and the property manager.
        </p>
      </InfoSection>

      <InfoContact>
        <InfoLinkGrid
          links={[
            {
              href: "/trips/lookup",
              label: "Find my booking",
              description: "Check status, payment and cancellation options.",
            },
            {
              href: "/help",
              label: "Help centre",
              description: "More answers about payments, check-in and refunds.",
            },
          ]}
        />
      </InfoContact>
    </InfoPage>
  );
}
