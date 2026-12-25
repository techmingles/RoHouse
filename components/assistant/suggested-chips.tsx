"use client";

export function SuggestedChips({
  chips,
  onSelect,
  disabled = false,
  compact = false,
}: {
  chips: readonly string[];
  onSelect: (chip: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  if (chips.length === 0) return null;
  return (
    <div
      className="flex flex-wrap gap-2"
      role="group"
      aria-label="Suggested questions"
      data-testid="assistant-chips"
    >
      {chips.map((chip) => (
        <button
          key={chip}
          type="button"
          onClick={() => onSelect(chip)}
          disabled={disabled}
          className={`rounded-full border border-border bg-card text-left font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 ${
            compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
          }`}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}
