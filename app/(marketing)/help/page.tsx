import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  InfoContact,
  InfoLinkGrid,
  InfoPage,
  InfoSection,
  infoLinkClass,
} from "@/components/marketing/info-page";
import { FALLBACK_FAQ_ITEMS } from "@/lib/ai/faq";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Help centre",
  description:
    "Answers to common RoHouse questions: checking a booking, payments, check-in times, ID proof, cancellations, refunds, listing a property and the AI assistant.",
  path: "/help",
});

type FaqItem = { question: string; answer: ReactNode };

const BASE_FAQ: FaqItem[] = FALLBACK_FAQ_ITEMS.map((item) => ({
  question: item.question,
  answer: item.answer,
}));

const EXTRA_FAQ: FaqItem[] = [
  {
    question: "How do I find my booking?",
    answer: (
      <>
        Go to{" "}
        <Link href="/trips/lookup" className={infoLinkClass}>
          Trips lookup
        </Link>{" "}
        and enter your booking reference (it looks like RH-7F3K9Q) together with the
        email address you used at checkout.
      </>
    ),
  },
  {
    question: "How do I cancel my booking?",
    answer: (
      <>
        Open your booking from the Trips lookup page. If the stay&apos;s cancellation
        policy allows online cancellation at that point, you&apos;ll see a cancellation
        option that tells you whether a refund is due before you confirm. The exact
        windows are on the{" "}
        <Link href="/cancellation-policies" className={infoLinkClass}>
          cancellation policies
        </Link>{" "}
        page.
      </>
    ),
  },
  {
    question: "When will I get my refund?",
    answer:
      "When you cancel, your booking records whether a refund is due under the stay's policy — 0%, 50% or 100% of the amount paid. Refunds are returned to the original payment method; email support@rohouse.in if you need the status of a refund.",
  },
  {
    question: "Can I change my dates or guests after booking?",
    answer:
      "Date and guest changes aren't self-service yet. You can cancel under the stay's policy and make a new booking, or email support@rohouse.in and we'll help you sort it out.",
  },
  {
    question: "How do I list my property on RoHouse?",
    answer: (
      <>
        Property managers and hosts use the manager console at{" "}
        <Link href="/admin/login" className={infoLinkClass}>
          /admin/login
        </Link>
        . Access is provided by the RoHouse team. Once signed in, create a listing in
        the listing wizard, add photos, amenities and house rules, set your pricing and
        cancellation policy, then publish it when it&apos;s ready.
      </>
    ),
  },
  {
    question: "Does the AI assistant book or cancel stays for me?",
    answer:
      "No. Ask RoHouse is read-only. It can search stays, check availability, quote prices, look up a booking when the reference and booking email match, and explain cancellation policies — but it can't create, change or cancel bookings or take payments.",
  },
  {
    question: "How is my personal data handled?",
    answer: (
      <>
        Read the{" "}
        <Link href="/privacy" className={infoLinkClass}>
          privacy policy
        </Link>{" "}
        for what we collect, how payments are handled by Razorpay, and how assistant
        conversations are stored.
      </>
    ),
  },
];

const FAQ_ITEMS: FaqItem[] = [...BASE_FAQ, ...EXTRA_FAQ];

export default function HelpPage() {
  return (
    <InfoPage
      eyebrow="Help centre"
      title="How can we help?"
      lede="Quick answers about booking stays, managing a trip and listing a property on RoHouse. If you can't find what you need, email support@rohouse.in."
    >
      <section aria-labelledby="faq-heading" className="flex flex-col gap-3">
        <h2 id="faq-heading" className="text-xl font-semibold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="flex flex-col gap-3">
          {FAQ_ITEMS.map((item) => (
            <details
              key={item.question}
              className="group rounded-xl border border-border bg-card px-5 py-4 shadow-[var(--shadow-card)]"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-left text-[15px] font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                {item.question}
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </div>
            </details>
          ))}
        </div>
      </section>

      <InfoSection title="Useful links">
        <InfoLinkGrid
          links={[
            {
              href: "/trips/lookup",
              label: "Trips lookup",
              description: "Find and manage an existing booking.",
            },
            {
              href: "/cancellation-policies",
              label: "Cancellation policies",
              description: "Refund windows for Flexible, Moderate and Strict stays.",
            },
            {
              href: "/how-it-works",
              label: "How it works",
              description: "The full guest and property manager journey.",
            },
            {
              href: "/admin/login",
              label: "Property manager sign in",
              description: "Access the admin console for listings and bookings.",
            },
          ]}
        />
      </InfoSection>

      <InfoContact />
    </InfoPage>
  );
}
