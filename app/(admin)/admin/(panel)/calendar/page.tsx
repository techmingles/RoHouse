import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CalendarBoard } from "@/components/admin/calendar-board";
import { getAdminCalendar } from "@/lib/admin/calendar";
import { parseAdminCalendarQuery } from "@/lib/validation/admin-bookings";

export const metadata: Metadata = {
  title: "Calendar",
  description: "Manage availability across RoHouse stays.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AdminCalendarPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <CalendarContent searchParams={searchParams} />
    </Suspense>
  );
}

function CalendarSkeleton() {
  return (
    <div>
      <div className="mb-6 space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="h-9 w-44 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted" />
      </div>
      <div className="h-[560px] animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

async function CalendarContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  // searchParams was awaited above; mark dynamic IO before Prisma reads.
  await io();
  const query = parseAdminCalendarQuery(params);
  const calendar = await getAdminCalendar(query);

  return (
    <div>
      <AdminPageHeader
        eyebrow="Availability"
        title="Calendar"
        description="Every stay side by side. Drag across days to block dates, unblock ranges, open an overlapping booking or create a manual booking — public availability updates immediately."
      />
      <CalendarBoard
        key={`${calendar.from}:${calendar.to}:${query.listingId}`}
        calendar={calendar}
        listingId={query.listingId}
      />
    </div>
  );
}
