"use client";

import { Minus, Plus } from "lucide-react";
import {
  DEFAULT_GUESTS,
  MAX_SEARCH_GUESTS,
  formatGuestsLabel,
  type GuestCounts,
} from "@/lib/guests";

export { DEFAULT_GUESTS, MAX_SEARCH_GUESTS, formatGuestsLabel };
export type { GuestCounts };

type RowKey = keyof GuestCounts;

const ROWS: Array<{ key: RowKey; label: string; hint: string }> = [
  { key: "adults", label: "Adults", hint: "Ages 13 or above" },
  { key: "children", label: "Children", hint: "Ages 2–12" },
  { key: "infants", label: "Infants", hint: "Under 2" },
];

export function GuestStepper({
  value,
  onChange,
  maxGuests = MAX_SEARCH_GUESTS,
}: {
  value: GuestCounts;
  onChange: (next: GuestCounts) => void;
  maxGuests?: number;
}) {
  const payingGuests = value.adults + value.children;

  return (
    <div className="flex flex-col gap-4">
      {ROWS.map((row) => {
        const current = value[row.key];
        const canDecrease = row.key === "adults" ? current > 1 : current > 0;
        const canIncrease =
          row.key === "infants" ? current < 5 : payingGuests < maxGuests;
        return (
          <div key={row.key} className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">{row.label}</p>
              <p className="text-xs text-muted-foreground">{row.hint}</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label={`Decrease ${row.label.toLowerCase()}`}
                disabled={!canDecrease}
                onClick={() => onChange({ ...value, [row.key]: current - 1 })}
                className="flex size-9 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="size-3.5" aria-hidden />
              </button>
              <span
                className="w-5 text-center text-sm font-medium tabular-nums"
                aria-live="polite"
              >
                {current}
              </span>
              <button
                type="button"
                aria-label={`Increase ${row.label.toLowerCase()}`}
                disabled={!canIncrease}
                onClick={() => onChange({ ...value, [row.key]: current + 1 })}
                className="flex size-9 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        );
      })}
      {payingGuests >= maxGuests && (
        <p className="text-xs text-muted-foreground" role="status">
          This stay allows up to {maxGuests} guests.
        </p>
      )}
    </div>
  );
}
