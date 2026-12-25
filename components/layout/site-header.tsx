"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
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
  const muted = overlay ? "text-white" : "text-muted-foreground";
  const navHover = overlay ? "hover:text-white/80" : "hover:text-foreground";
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
              className={`${muted} transition-colors ${navHover}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-3 sm:flex">
          <Link
            href="/admin/login"
            className={`text-sm font-medium ${muted} transition-colors ${navHover}`}
          >
            Sign in
          </Link>
          <Button
            asChild
            variant={overlay ? "outline" : "default"}
            size="sm"
            className={
              overlay
                ? "border-white/40 bg-white text-foreground hover:bg-white/90 hover:text-foreground"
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Only the trigger sits on the hero overlay; the dialog itself is always a
  // solid card, so its contents use foreground ink regardless of the header.
  const triggerInk = overlay ? "text-white" : "text-foreground";

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
        "a[href], button:not([disabled])",
      );
      const first = focusables?.[0];
      const last = focusables?.[focusables.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  function closeAndRestoreFocus() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="sm:hidden">
      <button
        ref={triggerRef}
        type="button"
        className={`flex size-9 items-center justify-center rounded-lg ${triggerInk}`}
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu className="size-5" aria-hidden />
      </button>
      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Site menu"
          className="fixed inset-0 z-50 bg-card text-foreground"
        >
          <div className="container-page flex h-16 items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2 font-display text-xl tracking-tight text-foreground"
              onClick={() => setOpen(false)}
            >
              <RoofGlyph className="size-5" aria-hidden />
              {APP_NAME}
            </Link>
            <button
              ref={closeRef}
              type="button"
              className="flex size-9 items-center justify-center rounded-lg text-foreground"
              aria-label="Close menu"
              onClick={closeAndRestoreFocus}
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
                className="text-foreground"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/admin/login"
              className="text-foreground"
              onClick={() => setOpen(false)}
            >
              Sign in
            </Link>
            <Link
              href="/admin/listings/new"
              className="text-foreground"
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
