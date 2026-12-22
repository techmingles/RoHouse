import type { Metadata } from "next";
import { PhasePlaceholder } from "@/components/admin/phase-placeholder";

export const metadata: Metadata = {
  title: "Bookings",
  description: "Manage RoHouse bookings.",
  robots: { index: false, follow: false },
};

export default function AdminBookingsPage() {
  return (
    <PhasePlaceholder
      eyebrow="Reservations"
      title="Bookings"
      description="Review, confirm and modify guest bookings from one place."
      phaseLabel="Bookings are coming in Phase 6"
      points={[
        "Searchable, filterable bookings table",
        "Booking drawer with price breakdown and timeline",
        "Confirm, cancel with a reason, and modify dates",
        "Manual booking creation with conflict checks",
      ]}
    />
  );
}
