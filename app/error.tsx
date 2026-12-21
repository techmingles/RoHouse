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
    <main className="flex flex-1 items-center">
      <ErrorState error={error} retry={retry} />
    </main>
  );
}
