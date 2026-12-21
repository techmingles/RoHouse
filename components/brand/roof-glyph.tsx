import type { SVGProps } from "react";

/**
 * Small roof glyph used in the RoHouse wordmark logo.
 * Inherits color via `currentColor`; size via className.
 */
export function RoofGlyph(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M3 20V9l9-6 9 6v11" />
      <path d="M8 20v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6" />
    </svg>
  );
}
