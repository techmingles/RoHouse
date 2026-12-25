import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";

/** Shared shell for static public info pages (about, help, policies, privacy, terms). */
export function InfoPage({
  eyebrow,
  title,
  lede,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <div className="container-page max-w-4xl py-12 md:py-16">
      <header className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">
          {eyebrow}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight tracking-tight md:text-5xl">
          {title}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground md:text-lg">
          {lede}
        </p>
        {updated ? (
          <p className="mt-3 text-xs text-muted-foreground">Last updated: {updated}</p>
        ) : null}
      </header>
      <div className="mt-10 flex flex-col gap-6">{children}</div>
    </div>
  );
}

export function InfoSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] md:p-8">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 text-[15px] leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export const infoLinkClass =
  "font-medium text-primary underline underline-offset-4 hover:text-primary-hover";

export function InfoLinkGrid({
  links,
}: {
  links: ReadonlyArray<{ href: string; label: string; description: string }>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="group rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary hover:bg-primary-soft/40 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          <span className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
            {link.label}
            <ArrowRight
              className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </span>
          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
            {link.description}
          </span>
        </Link>
      ))}
    </div>
  );
}

export function InfoContact({ children }: { children?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-primary-soft/60 p-6 md:p-8">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
        <Mail className="size-5 text-primary" aria-hidden />
        Still need a hand?
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
        Email{" "}
        <a href="mailto:support@rohouse.in" className={infoLinkClass}>
          support@rohouse.in
        </a>{" "}
        and our team will get back to you.
      </p>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}
