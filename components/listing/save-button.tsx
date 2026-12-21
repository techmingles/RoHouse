"use client";

import { Heart } from "lucide-react";
import { useState } from "react";

/** Heart toggle on listing cards. Local-only until saved-stays ships. */
export function SaveButton({ title }: { title: string }) {
  const [saved, setSaved] = useState(false);

  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setSaved((value) => !value);
      }}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${title} from saved stays` : `Save ${title}`}
      className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm transition-transform duration-150 hover:scale-110 focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
    >
      <Heart
        className={`size-4.5 transition-colors ${saved ? "fill-primary text-primary" : "text-foreground"}`}
        aria-hidden
      />
    </button>
  );
}
