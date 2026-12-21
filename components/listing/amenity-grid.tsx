"use client";

import { useState } from "react";
import { AmenityIcon } from "@/components/listing/amenity-icon";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ListingAmenityDto } from "@/lib/listing-detail";

const CATEGORY_LABELS: Record<string, string> = {
  essentials: "Essentials",
  features: "Features",
  safety: "Safety",
  accessibility: "Accessibility",
};

function AmenityItem({ amenity }: { amenity: ListingAmenityDto }) {
  return (
    <li className="flex items-center gap-3 text-sm text-foreground">
      <AmenityIcon
        icon={amenity.icon}
        className="size-5 shrink-0 text-muted-foreground"
      />
      <span>{amenity.label}</span>
    </li>
  );
}

export function AmenityGrid({ amenities }: { amenities: ListingAmenityDto[] }) {
  const [open, setOpen] = useState(false);
  if (amenities.length === 0) return null;

  const preview = amenities.slice(0, 6);
  const hiddenCount = amenities.length - preview.length;

  return (
    <section aria-labelledby="amenities-heading">
      <h2 id="amenities-heading" className="text-xl font-semibold">
        What this place offers
      </h2>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {preview.map((amenity) => (
          <AmenityItem key={amenity.key} amenity={amenity} />
        ))}
      </ul>
      {hiddenCount > 0 && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              className="mt-4 inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Show all {amenities.length} amenities
            </button>
          </DialogTrigger>
          <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg font-semibold">
                What this place offers
              </DialogTitle>
            </DialogHeader>
            {Object.entries(
              amenities.reduce<Record<string, ListingAmenityDto[]>>(
                (groups, amenity) => {
                  const category = amenity.category || "essentials";
                  (groups[category] ??= []).push(amenity);
                  return groups;
                },
                {},
              ),
            ).map(([category, items]) => (
              <div key={category}>
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {CATEGORY_LABELS[category] ?? category}
                </h3>
                <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {items.map((amenity) => (
                    <AmenityItem key={amenity.key} amenity={amenity} />
                  ))}
                </ul>
              </div>
            ))}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
