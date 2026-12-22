import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/admin/phase-placeholder";

export const metadata: Metadata = {
  title: "Settings",
  description: "RoHouse admin workspace settings.",
  robots: { index: false, follow: false },
};

export default function AdminSettingsPage() {
  return (
    <PhasePlaceholder
      eyebrow="Workspace"
      title="Settings"
      description="Team accounts, payout details and workspace preferences."
      phaseLabel="Workspace settings are coming in Phase 6+"
      points={[
        "Admin and manager account management",
        "Payout and tax details",
        "Notification preferences",
        "Cancellation policy defaults",
      ]}
    />
  );
}
