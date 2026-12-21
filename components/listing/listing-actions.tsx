"use client";

import { useState } from "react";
import { Check, Heart, Share2 } from "lucide-react";

/**
 * Detail page title-row actions: native share / copy link and a local save
 * toggle (saved-stays persistence ships later).
 */
export function ListingActions({ title }: { title: string }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // User dismissed the share sheet or clipboard access was blocked.
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        onClick={handleShare}
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-foreground underline-offset-4 transition-colors hover:bg-muted"
        aria-label={copied ? "Link copied" : "Share this stay"}
      >
        {copied ? (
          <Check className="size-4" aria-hidden />
        ) : (
          <Share2 className="size-4" aria-hidden />
        )}
        <span>{copied ? "Copied" : "Share"}</span>
      </button>
      <button
        type="button"
        onClick={() => setSaved((value) => !value)}
        aria-pressed={saved}
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-foreground underline-offset-4 transition-colors hover:bg-muted"
      >
        <Heart
          className={`size-4 ${saved ? "fill-primary text-primary" : ""}`}
          aria-hidden
        />
        <span>{saved ? "Saved" : "Save"}</span>
      </button>
    </div>
  );
}
