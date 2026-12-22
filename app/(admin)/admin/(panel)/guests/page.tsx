import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/admin/phase-placeholder";

export const metadata: Metadata = {
  title: "Guests",
  description: "View RoHouse guests and their stays.",
  robots: { index: false, follow: false },
};

export default function AdminGuestsPage() {
  return (
    <PhasePlaceholder
      eyebrow="People"
      title="Guests"
      description="Guest profiles, contact details and booking history."
      phaseLabel="Guest management is coming in Phase 6"
      points={[
        "Guest directory with search",
        "Stay history and total spend",
        "Quick access to upcoming check-ins",
        "Notes shared across the team",
      ]}
    />
  );
}
