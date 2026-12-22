import { Clock } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";

/** Friendly "coming soon" screen for admin sections shipped in later phases. */
export function PhasePlaceholder({
  eyebrow,
  title,
  description,
  phaseLabel,
  points,
}: {
  eyebrow: string;
  title: string;
  description: string;
  phaseLabel: string;
  points: string[];
}) {
  return (
    <div>
      <AdminPageHeader eyebrow={eyebrow} title={title} description={description} />
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Clock className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 text-base font-semibold text-foreground">{phaseLabel}</h2>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          This section is part of the next build phase. Everything below is on the way:
        </p>
        <ul className="mt-4 grid max-w-lg grid-cols-1 gap-1.5 text-left text-sm text-muted-foreground sm:grid-cols-2">
          {points.map((point) => (
            <li key={point} className="flex items-start gap-2">
              <span
                className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                aria-hidden
              />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
