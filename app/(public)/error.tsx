"use client";

import { ErrorState } from "@/components/layout/error-state";

/** Public-route error boundary — keeps header/footer visible. */
export default function PublicError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorState error={error} retry={retry} />;
}
