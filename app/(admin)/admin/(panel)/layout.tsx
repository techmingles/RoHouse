import type { ReactNode } from "react";
import { Suspense } from "react";
import { PanelGate } from "@/components/admin/panel-gate";

/** Skeleton shown while the admin session is checked. */
function PanelShellFallback() {
  return (
    <div className="flex min-h-screen bg-background">
      <div className="hidden w-[248px] shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <div className="flex h-16 items-center gap-2 border-b border-sidebar-border px-5">
          <div className="size-7 animate-pulse rounded-lg bg-muted" />
          <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        </div>
        <div className="space-y-2 p-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-9 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="h-16 border-b border-border bg-card" />
        <div className="mx-auto w-full max-w-[1200px] space-y-4 p-6 lg:p-8">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-muted" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="h-28 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </div>
  );
}

/**
 * Guarded admin panel layout (route group keeps URLs at `/admin/...`).
 * `PanelGate` reads cookies through `auth()`, so it lives inside Suspense to
 * satisfy Cache Components partial prerendering.
 */
export default function AdminPanelLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PanelShellFallback />}>
      <PanelGate>{children}</PanelGate>
    </Suspense>
  );
}
