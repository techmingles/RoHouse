import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { RoofGlyph } from "@/components/brand/roof-glyph";
import { LAUNCH_CITIES } from "@/lib/constants";

const columns = [
  {
    title: "Discover",
    links: [
      { label: "Stays", href: "/search" },
      { label: "Goa", href: "/search?destination=Goa" },
      { label: "Mumbai", href: "/search?destination=Mumbai" },
      { label: "Jaipur", href: "/search?destination=Jaipur" },
      { label: "Manali", href: "/search?destination=Manali" },
    ],
  },
  {
    title: "RoHouse",
    links: [
      { label: "How it works", href: "/how-it-works" },
      { label: "About us", href: "/about" },
      { label: "List your place", href: "/admin/listings/new" },
    ],
  },
  {
    title: "Support",
    links: [
      { label: "Help centre", href: "/help" },
      { label: "Contact us", href: "mailto:support@rohouse.in" },
      { label: "Cancellation policies", href: "/cancellation-policies" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="container-page py-12">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:grid-cols-5">
          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-display text-xl tracking-tight text-foreground"
            >
              <RoofGlyph className="size-5 text-primary" aria-hidden />
              {APP_NAME}
            </Link>
            <p className="mt-3 max-w-xs text-sm text-muted-foreground">
              Verified stays across Goa, Mumbai, Jaipur and Manali — transparent ₹
              pricing, live availability, UPI-friendly checkout.
            </p>
          </div>
          {columns.map((column) => (
            <div key={column.title}>
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {column.title}
              </h2>
              <ul className="mt-4 flex flex-col gap-2 text-sm">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Launch cities
            </h2>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              {LAUNCH_CITIES.map((city) => (
                <li key={city.name}>
                  <Link
                    href={`/search?destination=${city.name}`}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    {city.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <span>© {APP_NAME} · India · All prices in ₹ INR</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms
            </Link>
            <span>English (IN)</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
