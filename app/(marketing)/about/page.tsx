import type { Metadata } from "next";
import Link from "next/link";
import {
  InfoContact,
  InfoLinkGrid,
  InfoPage,
  InfoSection,
  infoLinkClass,
} from "@/components/marketing/info-page";
import { LAUNCH_CITIES } from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "About us",
  description:
    "RoHouse is an India-first short-term rental marketplace: verified stays, transparent ₹ pricing, live availability, a property manager console and a self-hosted AI assistant.",
  path: "/about",
});

const PRINCIPLES = [
  {
    title: "Verified stays",
    body: "Every stay is created and reviewed in the manager console before it is published. Draft and archived listings never appear on the public site.",
  },
  {
    title: "Honest ₹ pricing",
    body: "Nightly rate, long-stay discounts, extra-guest fee, cleaning fee, service fee and tax are itemised in the price panel — and recalculated on the server before payment.",
  },
  {
    title: "Live availability",
    body: "Confirmed bookings, pending payment holds and property-manager blocks all remove dates from the calendar, so what you see is what you can book.",
  },
  {
    title: "India-first by default",
    body: "Prices in INR with Indian digit grouping, check-in and cancellation rules in IST, 10-digit Indian mobile numbers and UPI-friendly Razorpay checkout.",
  },
  {
    title: "Tools for property managers",
    body: "A single console for listings, bookings, manual bookings, calendar blocks, seasonal price overrides, guests, fee settings and assistant logs.",
  },
  {
    title: "AI with guardrails",
    body: "Ask RoHouse runs on a self-hosted Ollama model with read-only tools. Booking lookups require the matching reference and email, and the assistant never writes to your booking.",
  },
];

export default function AboutPage() {
  return (
    <InfoPage
      eyebrow="About RoHouse"
      title="Short stays across India, with the fine print up front"
      lede="RoHouse is an India-first short-term rental marketplace that connects guests with verified apartments, villas, studios and lofts — and gives the people managing them one console to run the whole operation."
    >
      <InfoSection title="Why we built RoHouse">
        <p>
          Booking a short stay in India should be simple: clear photos, a total that
          matches what you pay, dates that are actually free, and a confirmation you can
          trust. RoHouse brings those pieces together with UPI-friendly payments,
          transparent rupee pricing and cancellation rules written in plain language.
        </p>
        <p>
          For property managers, the same platform handles the work behind the scenes —
          publishing stays, keeping the calendar accurate, adjusting nightly rates for
          peak dates and keeping track of bookings and guests.
        </p>
      </InfoSection>

      <InfoSection title="What we stand for">
        <div className="grid gap-4 sm:grid-cols-2">
          {PRINCIPLES.map((principle) => (
            <div
              key={principle.title}
              className="rounded-xl border border-border bg-muted/30 p-4"
            >
              <h3 className="text-base font-semibold text-foreground">
                {principle.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {principle.body}
              </p>
            </div>
          ))}
        </div>
      </InfoSection>

      <InfoSection title="Where we operate today">
        <p>
          Our launch destinations cover four distinct kinds of Indian break. More cities
          will be added as verified stays come on board.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {LAUNCH_CITIES.map((city) => (
            <Link
              key={city.name}
              href={`/search?destination=${encodeURIComponent(city.name)}`}
              className="group rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary hover:bg-primary-soft/40 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
            >
              <p className="text-xs font-medium tracking-wide text-primary uppercase">
                {city.region}
              </p>
              <p className="mt-0.5 text-base font-semibold text-foreground">
                {city.name}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{city.blurb}</p>
            </Link>
          ))}
        </div>
      </InfoSection>

      <InfoSection title="Built for guests and hosts together">
        <p>
          The guest site and the manager console share one pricing engine and one
          availability engine. That means the total a guest sees, the quote checkout
          confirms and the booking a property manager sees are calculated the same way —
          and two guests can never book the same nights.
        </p>
        <p>
          The Ask RoHouse assistant is optional and self-hosted. It answers from live
          listing, pricing and policy data using read-only tools; if the local model is
          offline, it tells you and points you to{" "}
          <a href="mailto:support@rohouse.in" className={infoLinkClass}>
            support@rohouse.in
          </a>
          .
        </p>
      </InfoSection>

      <InfoContact>
        <InfoLinkGrid
          links={[
            {
              href: "/how-it-works",
              label: "How it works",
              description: "The guest journey and the manager console explained.",
            },
            {
              href: "/cancellation-policies",
              label: "Cancellation policies",
              description: "How refunds and cancellation windows work.",
            },
            {
              href: "/privacy",
              label: "Privacy",
              description: "What we collect and how your data is used.",
            },
            {
              href: "/terms",
              label: "Terms",
              description: "The terms that apply when you use RoHouse.",
            },
          ]}
        />
      </InfoContact>
    </InfoPage>
  );
}
