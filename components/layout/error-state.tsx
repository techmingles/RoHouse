"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shared error boundary UI: retry the segment or head home. */
export function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center md:py-28">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <AlertTriangle className="size-7" aria-hidden />
      </span>
      <p className="mt-6 text-xs font-semibold tracking-wide text-primary uppercase">
        Something went wrong
      </p>
      <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight md:text-4xl">
        We hit a snag loading this page.
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        It&apos;s on us, not you. Try again in a moment — if it keeps happening, head
        back home and browse from there.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Button type="button" onClick={() => retry()} className="gap-2">
          <RotateCw className="size-4" aria-hidden />
          Try again
        </Button>
        <Button asChild variant="outline" className="gap-2">
          <Link href="/">
            <Home className="size-4" aria-hidden />
            Back to home
          </Link>
        </Button>
      </div>
    </div>
  );
}
