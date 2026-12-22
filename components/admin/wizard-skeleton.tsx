/** Loading placeholder for the listing wizard (new / edit pages). */
export function WizardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="h-10 w-72 max-w-full animate-pulse rounded-lg bg-muted" />
        <div className="h-4 w-52 animate-pulse rounded bg-muted" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[228px_minmax(0,1fr)]">
        <div className="hidden h-80 animate-pulse rounded-xl bg-muted lg:block" />
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl bg-muted" />
          <div className="h-[460px] animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </div>
  );
}
