import Link from "next/link";
import { Compass, Home, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shared 404 body rendered by the app-level and public-route not-found files. */
export function NotFoundContent() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center md:py-28">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <Compass className="size-7" aria-hidden />
      </span>
      <p className="mt-6 text-xs font-semibold tracking-wide text-primary uppercase">
        404 — Page not found
      </p>
      <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight md:text-4xl">
        This page checked out early.
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        The stay or page you&apos;re looking for may have been removed, or the link
        might be mistyped. Let&apos;s get you back to planning your trip.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Button asChild className="gap-2">
          <Link href="/">
            <Home className="size-4" aria-hidden />
            Back to home
          </Link>
        </Button>
        <Button asChild variant="outline" className="gap-2">
          <Link href="/search">
            <Search className="size-4" aria-hidden />
            Browse stays
          </Link>
        </Button>
      </div>
    </div>
  );
}
