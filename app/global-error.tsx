"use client";

import { useEffect } from "react";
import "./globals.css";

/**
 * Last-resort boundary when the root layout itself fails.
 * Must render its own <html> and <body>.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en-IN">
      <body className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center text-foreground antialiased">
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">
          RoHouse
        </p>
        <h1 className="mt-2 font-display text-3xl tracking-tight">
          Something went wrong on our side.
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          Please try again in a moment.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
