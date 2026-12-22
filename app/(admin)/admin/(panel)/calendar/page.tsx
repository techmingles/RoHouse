import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/admin/phase-placeholder";

export const metadata: Metadata = {
  title: "Calendar",
  description: "Manage availability across RoHouse stays.",
  robots: { index: false, follow: false },
};

export default function AdminCalendarPage() {
  return (
    <PhasePlaceholder
      eyebrow="Availability"
      title="Calendar"
      description="See every stay side by side and control what guests can book."
      phaseLabel="The calendar board is coming in Phase 6"
      points={[
        "Rows by listing, days across the month",
        "Drag-select dates to block or unblock",
        "Create a booking directly from the calendar",
        "Conflict prevention over existing bookings",
      ]}
    />
  );
}
