"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Suspense, useState } from "react";
import { APP_NAME } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { RoofGlyph } from "@/components/brand/roof-glyph";

export type SiteHeaderVariant = "overlay" | "solid";

const navLinks = [
  { label: "Stays", href: "/search" },
  { label: "Trips", href: "/trips/lookup" },
  { label: "How it works", href: "/how-it-works" },
];

/**
 * `usePathname()` resolves at build time on static routes, but suspends on
 * dynamic routes without generateStaticParams (e.g. /booking/[reference]).
 * The Suspense boundary lets those routes prerender the shell and stream the
 * header in at request time.
 */
export function SiteHeader({ variant }: { variant?: SiteHeaderVariant }) {
  const overlay = variant === "overlay";
  const pos = overlay ? "absolute" : "sticky top-0";
  return (
    <Suspense
      fallback={
        <header
          className={`right-0 left-0 z-50 w-full border-b backdrop-blur-sm ${pos} ${
            overlay ? "border-white/20 bg-transparent" : "border-border bg-card/90"
          }`}
        >
          <div className="container-page flex h-16 items-center justify-between gap-4">
            <Link
              href="/"
              className={`flex items-center gap-2 font-display text-xl tracking-tight ${
                overlay ? "text-white" : "text-foreground"
              }`}
            >
              <RoofGlyph className="size-5" aria-hidden />
              {APP_NAME}
            </Link>
          </div>
        </header>
      }
    >
      <SiteHeaderContent variant={variant} />
    </Suspense>
  );
}

function SiteHeaderContent({ variant }: { variant?: SiteHeaderVariant }) {
  const pathname = usePathname();
  const resolved = variant ?? (pathname === "/" ? "overlay" : "solid");
  const overlay = resolved === "overlay";
  const ink = overlay ? "text-white" : "text-foreground";
  const muted = overlay ? "text-white/80" : "text-muted-foreground";
  const border = overlay ? "border-white/20" : "border-border";
  const bg = overlay ? "bg-transparent" : "bg-card/90";
  const pos = overlay ? "absolute" : "sticky top-0";

  return (
    <header
      className={`right-0 left-0 z-50 w-full border-b ${pos} ${border} ${bg} backdrop-blur-sm`}
    >
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className={`flex items-center gap-2 font-display text-xl tracking-tight ${ink}`}
        >
          <RoofGlyph className="size-5" aria-hidden />
          {APP_NAME}
        </Link>
        <nav
          className="hidden items-center gap-6 text-sm font-medium sm:flex"
          aria-label="Main"
        >
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`${muted} hover:${overlay ? "text-white" : "text-foreground"}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-3 sm:flex">
          <Link
            href="/auth/signin"
            className={`text-sm font-medium ${muted} hover:${overlay ? "text-white" : "text-foreground"}`}
          >
            Sign in
          </Link>
          <Button
            asChild
            variant={overlay ? "outline" : "default"}
            size="sm"
            className={
              overlay
                ? "border-white/30 text-white hover:bg-white/20 hover:text-white"
                : undefined
            }
          >
            <Link href="/admin/listings/new">List your place</Link>
          </Button>
        </div>
        <MobileMenu overlay={overlay} />
      </div>
    </header>
  );
}

function MobileMenu({ overlay }: { overlay: boolean }) {
  const [open, setOpen] = useState(false);
  const ink = overlay ? "text-white" : "text-foreground";

  return (
    <div className="sm:hidden">
      <button
        type="button"
        className={`flex size-9 items-center justify-center rounded-lg ${ink}`}
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu className="size-5" aria-hidden />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-card">
          <div className="container-page flex h-16 items-center justify-between">
            <Link
              href="/"
              className={`flex items-center gap-2 font-display text-xl tracking-tight ${ink}`}
              onClick={() => setOpen(false)}
            >
              <RoofGlyph className="size-5" aria-hidden />
              {APP_NAME}
            </Link>
            <button
              type="button"
              className={`flex size-9 items-center justify-center rounded-lg ${ink}`}
              aria-label="Close menu"
              onClick={() => setOpen(false)}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <nav
            className="container-page mt-4 flex flex-col gap-4 text-lg font-medium"
            aria-label="Mobile"
          >
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={ink}
                onClick={() => setOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <Link href="/auth/signin" className={ink} onClick={() => setOpen(false)}>
              Sign in
            </Link>
            <Link
              href="/admin/listings/new"
              className={ink}
              onClick={() => setOpen(false)}
            >
              List your place
            </Link>
          </nav>
        </div>
      )}
    </div>
  );
}
