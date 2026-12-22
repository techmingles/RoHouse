"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Loader2,
  Save,
} from "lucide-react";
import { StatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ListingStatus } from "@/lib/generated/prisma/enums";
import { WIZARD_STEPS, type WizardStepId } from "@/lib/validation/admin";
import { cn } from "@/lib/utils";

export type WizardSaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; savedAt: number }
  | { kind: "error"; message: string };

type Tone = "muted" | "saving" | "saved" | "error" | "dirty";

const TONE_CLASS: Record<Tone, string> = {
  muted: "border-border bg-muted text-muted-foreground",
  saving: "border-border bg-muted text-muted-foreground",
  saved: "border-success/30 bg-success/10 text-success",
  error: "border-destructive/30 bg-destructive/5 text-destructive",
  dirty: "border-warning/30 bg-warning/10 text-warning",
};

/**
 * Autosave status pill in the wizard header. The ticking "Saved Ns ago" label
 * is only computed after mount so server HTML and the first client render
 * match (`now` starts as `null`).
 */
export function WizardSaveIndicator({
  saveState,
  dirty,
  hasDraft,
}: {
  saveState: WizardSaveState;
  dirty: boolean;
  hasDraft: boolean;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (saveState.kind !== "saved" || !hasDraft) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [saveState, hasDraft]);

  let label: string;
  let tone: Tone;
  if (saveState.kind === "saving") {
    label = "Saving...";
    tone = "saving";
  } else if (saveState.kind === "error") {
    label = saveState.message;
    tone = "error";
  } else if (!hasDraft) {
    label = "Not saved yet";
    tone = "muted";
  } else if (dirty) {
    label = "Unsaved changes";
    tone = "dirty";
  } else if (saveState.kind === "saved") {
    tone = "saved";
    if (saveState.savedAt === 0) {
      label = "Saved";
    } else if (now === null) {
      label = "Saved just now";
    } else {
      const seconds = Math.max(0, Math.floor((now - saveState.savedAt) / 1000));
      if (seconds < 5) label = "Saved just now";
      else if (seconds < 60) label = `Saved ${seconds}s ago`;
      else if (seconds < 3600) label = `Saved ${Math.floor(seconds / 60)}m ago`;
      else label = `Saved ${Math.floor(seconds / 3600)}h ago`;
    }
  } else {
    label = "Saved";
    tone = "saved";
  }

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex max-w-[260px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        TONE_CLASS[tone],
      )}
    >
      {tone === "saving" ? (
        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
      ) : tone === "error" ? (
        <AlertCircle className="size-3.5 shrink-0" aria-hidden />
      ) : tone === "saved" ? (
        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <Clock className="size-3.5 shrink-0" aria-hidden />
      )}
      <span className="truncate" title={label}>
        {label}
      </span>
    </span>
  );
}

export function WizardHeader({
  listingId,
  title,
  status,
  slug,
  step,
  saveState,
  dirty,
}: {
  listingId: string | null;
  title: string;
  status: ListingStatus;
  slug: string;
  step: WizardStepId;
  saveState: WizardSaveState;
  dirty: boolean;
}) {
  const index = WIZARD_STEPS.findIndex((item) => item.id === step);
  const meta = WIZARD_STEPS[index] ?? WIZARD_STEPS[0];
  return (
    <div>
      <Link
        href="/admin/listings"
        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All listings
      </Link>
      <div className="mt-2 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl leading-tight tracking-tight break-words text-foreground">
              {listingId ? title.trim() || "Untitled listing" : "New listing"}
            </h1>
            {listingId ? (
              <StatusBadge status={status} />
            ) : (
              <Badge variant="outline" className="bg-card">
                Unsaved draft
              </Badge>
            )}
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Step {index + 1} of {WIZARD_STEPS.length} ·{" "}
            <span className="font-medium text-foreground">{meta.label}</span> —{" "}
            {meta.description}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <WizardSaveIndicator
            saveState={saveState}
            dirty={dirty}
            hasDraft={listingId !== null}
          />
          {listingId ? (
            <Button asChild variant="outline" size="sm" className="h-9">
              <Link href={`/admin/listings/${listingId}/preview`}>
                <Eye className="size-4" aria-hidden />
                Preview
              </Link>
            </Button>
          ) : null}
          {listingId && status === "PUBLISHED" && slug ? (
            <Button asChild variant="outline" size="sm" className="h-9">
              <Link href={`/listings/${slug}`} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" aria-hidden />
                View live
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function WizardStepNav({
  current,
  isComplete,
  onSelect,
  disabled,
  variant,
}: {
  current: WizardStepId;
  isComplete: (id: WizardStepId) => boolean;
  onSelect: (id: WizardStepId) => void;
  disabled: boolean;
  variant: "sidebar" | "mobile";
}) {
  if (variant === "mobile") {
    return (
      <div
        role="group"
        aria-label="Listing steps"
        className="flex gap-1.5 overflow-x-auto pb-1"
      >
        {WIZARD_STEPS.map((meta, index) => {
          const active = meta.id === current;
          const complete = !active && isComplete(meta.id);
          return (
            <button
              key={meta.id}
              type="button"
              onClick={() => onSelect(meta.id)}
              disabled={disabled}
              aria-current={active ? "step" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : complete
                    ? "border-success/40 bg-success/10 text-success"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {complete ? (
                <Check className="size-3" aria-hidden />
              ) : (
                <span className="tabular-nums">{index + 1}</span>
              )}
              {meta.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <nav aria-label="Listing steps">
      <ol className="space-y-0.5">
        {WIZARD_STEPS.map((meta, index) => {
          const active = meta.id === current;
          const complete = !active && isComplete(meta.id);
          return (
            <li key={meta.id}>
              <button
                type="button"
                onClick={() => onSelect(meta.id)}
                disabled={disabled}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60",
                  active ? "bg-primary-soft" : "hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : complete
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {complete ? <Check className="size-3.5" aria-hidden /> : index + 1}
                </span>
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block truncate text-sm font-medium",
                      active ? "text-primary" : "text-foreground",
                    )}
                  >
                    {meta.label}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {meta.description}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function WizardFooter({
  onBack,
  onSaveDraft,
  onContinue,
  showBack,
  showContinue,
  continueLabel,
  busy,
  backDisabled,
  saveDisabled,
}: {
  onBack: () => void;
  onSaveDraft: () => void;
  onContinue: () => void;
  showBack: boolean;
  showContinue: boolean;
  continueLabel: string;
  busy: boolean;
  backDisabled: boolean;
  saveDisabled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 md:px-6">
      <div>
        {showBack ? (
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            disabled={backDisabled}
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onSaveDraft}
          disabled={busy || saveDisabled}
        >
          <Save className="size-4" aria-hidden />
          Save draft
        </Button>
        {showContinue ? (
          <Button type="button" onClick={onContinue} disabled={busy}>
            {continueLabel}
            <ArrowRight className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
