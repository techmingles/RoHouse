"use client";

import dynamic from "next/dynamic";

const DateRangePickerInner = dynamic(
  () =>
    import("@/components/booking/date-range-picker").then(
      (module) => module.DateRangePicker,
    ),
  { loading: () => <DateRangePickerSkeleton /> },
);

/** Placeholder shown while the calendar chunk loads (matches its height). */
export function DateRangePickerSkeleton() {
  return (
    <div className="animate-pulse" aria-hidden>
      <div className="flex items-center justify-between gap-3">
        <div className="size-9 rounded-full bg-muted" />
        <div className="h-5 w-36 rounded bg-muted" />
        <div className="size-9 rounded-full bg-muted" />
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1.5">
        {Array.from({ length: 42 }).map((_, index) => (
          <div key={index} className="aspect-square rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  );
}

/**
 * Lazy wrapper around the interactive availability calendar.
 * Keeps the calendar code out of the initial listing/checkout bundle and
 * shows a skeleton while it loads.
 */
export function DateRangePicker({
  listingId,
  className,
}: {
  listingId: string;
  className?: string;
}) {
  return <DateRangePickerInner listingId={listingId} className={className} />;
}
