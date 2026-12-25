"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { MessageCircle } from "lucide-react";
import type { AssistantPanelProps } from "@/components/assistant/assistant-panel";
import { Button } from "@/components/ui/button";
import { deriveAssistantContext } from "@/lib/ai/faq";
import { cn } from "@/lib/utils";

const LazyAssistantPanel = dynamic<AssistantPanelProps>(
  () =>
    import("@/components/assistant/assistant-panel").then((mod) => ({
      default: mod.AssistantPanel,
    })),
  { ssr: false, loading: () => null },
);

/**
 * Floating "Ask RoHouse" launcher mounted on public pages. The panel is
 * code-split and loaded on first open; page context + chips follow the URL.
 */
export function AssistantWidget({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const { page, listingSlug, bookingReference } = deriveAssistantContext(pathname);
  const pageContext = useMemo(
    () => ({
      page,
      ...(listingSlug ? { listingSlug } : {}),
      ...(bookingReference ? { bookingReference } : {}),
    }),
    [page, listingSlug, bookingReference],
  );

  // Keep the trigger clear of the mobile reserve bar on listing/checkout pages.
  const hasMobileBar =
    pathname.startsWith("/listings/") || pathname.startsWith("/book/");

  return (
    <>
      <Button
        type="button"
        size="icon"
        aria-label="Ask RoHouse — booking help"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
        className={cn(
          "fixed right-4 z-40 size-14 rounded-full shadow-lg sm:right-6",
          hasMobileBar ? "bottom-24 lg:bottom-6" : "bottom-5 sm:bottom-6",
        )}
        data-testid="assistant-trigger"
      >
        <MessageCircle className="size-6" aria-hidden />
      </Button>

      {loaded ? (
        <LazyAssistantPanel
          open={open}
          onOpenChange={setOpen}
          enabled={enabled}
          pageContext={pageContext}
        />
      ) : null}
    </>
  );
}
