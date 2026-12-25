"use client";

import { ErrorState } from "@/components/layout/error-state";

export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex flex-1 items-center focus:outline-none"
    >
      <ErrorState error={error} retry={retry} />
    </main>
  );
}
