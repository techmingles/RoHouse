"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  ManualBookingDialog,
  type ManualBookingListingOption,
} from "@/components/admin/manual-booking-dialog";
import { Button } from "@/components/ui/button";

/** "New booking" button + manual booking dialog for the Bookings page. */
export function NewBookingButton({
  listings,
}: {
  listings: ManualBookingListingOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" size="lg" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden />
        New booking
      </Button>
      <ManualBookingDialog
        open={open}
        onOpenChange={setOpen}
        listings={listings}
        onCreated={() => router.refresh()}
      />
    </>
  );
}
