import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import {
  ArrowRight,
  BadgeIndianRupee,
  BedDouble,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CircleAlert,
  Clock,
  FileEdit,
  ImageOff,
  Plus,
  TrendingUp,
} from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { OccupancyDonut, RevenueChart } from "@/components/admin/dashboard-charts";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getAdminStats,
  type AdminStats,
  type NeedsAttentionItem,
} from "@/lib/admin/stats";
import { ADMIN_RANGES, parseAdminRange, type AdminRange } from "@/lib/admin/stats-calc";
import { formatGuestsLabel } from "@/lib/guests";
import { formatDateIST, formatINR } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "RoHouse admin dashboard: revenue, bookings and occupancy.",
  robots: { index: false, follow: false },
};

const RANGE_LABELS: Record<AdminRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
  "12m": "12 months",
};

const RANGE_HINT: Record<AdminRange, string> = {
  "7d": "last 7 days",
  "30d": "last 30 days",
  "90d": "last 90 days",
  "12m": "last 12 months",
};

const ATTENTION_ICONS: Record<NeedsAttentionItem["type"], typeof FileEdit> = {
  DRAFT: FileEdit,
  NO_PHOTOS: ImageOff,
  PENDING_PAYMENT: Clock,
};

const BOOKING_STATUS_STYLE: Record<string, string> = {
  CONFIRMED: "border-success/30 bg-success/10 text-success",
  PENDING: "border-warning/30 bg-warning/10 text-warning",
  CANCELLED: "border-destructive/30 bg-destructive/5 text-destructive",
  COMPLETED: "border-border bg-muted text-muted-foreground",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function AdminDashboardPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-12 w-64 animate-pulse rounded-lg bg-muted" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="h-80 animate-pulse rounded-xl bg-muted xl:col-span-8" />
        <div className="h-80 animate-pulse rounded-xl bg-muted xl:col-span-4" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="h-72 animate-pulse rounded-xl bg-muted xl:col-span-7" />
        <div className="h-72 animate-pulse rounded-xl bg-muted xl:col-span-5" />
      </div>
    </div>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  // Request data is awaited above; mark dynamic IO before DB/time reads.
  await io();
  const range = parseAdminRange(first(params.range));
  const stats = await getAdminStats(range);
  const hint = RANGE_HINT[stats.range];
  const seriesTotal = stats.revenueSeries.reduce(
    (sum, point) => sum + point.revenuePaise,
    0,
  );

  const kpis = [
    {
      label: "Revenue",
      value: formatINR(stats.kpis.revenuePaise),
      hint: `Paid bookings, ${hint}`,
      icon: BadgeIndianRupee,
    },
    {
      label: "Confirmed bookings",
      value: String(stats.kpis.confirmedBookings),
      hint: `Confirmed or completed, ${hint}`,
      icon: CalendarCheck2,
    },
    {
      label: "Avg nightly rate",
      value: formatINR(stats.kpis.avgNightlyPaise),
      hint: "Revenue divided by paid nights",
      icon: TrendingUp,
    },
    {
      label: "Occupancy",
      value: `${stats.kpis.occupancyPct}%`,
      hint: `${stats.occupancy.occupiedNights} of ${stats.occupancy.availableNights} listing-nights booked`,
      icon: BedDouble,
    },
    {
      label: "Published listings",
      value: String(stats.kpis.publishedListings),
      hint: "Live on the public site",
      icon: Building2,
    },
  ];

  return (
    <div>
      <AdminPageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="Track revenue, bookings and occupancy across your stays. All dates and months are in IST."
        actions={
          <>
            <div
              className="inline-flex rounded-lg border border-border bg-card p-0.5"
              role="group"
              aria-label="Date range"
            >
              {ADMIN_RANGES.map((option) => (
                <Link
                  key={option}
                  href={option === "30d" ? "/admin" : `/admin?range=${option}`}
                  scroll={false}
                  aria-current={option === stats.range ? "true" : undefined}
                  className={
                    option === stats.range
                      ? "rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground"
                      : "rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  }
                >
                  {RANGE_LABELS[option]}
                </Link>
              ))}
            </div>
            <Button asChild size="lg">
              <Link href="/admin/listings/new">
                <Plus className="size-4" aria-hidden />
                New listing
              </Link>
            </Button>
          </>
        }
      />

      {/* Row 1: five KPI cards - 1 / 2 / 3 / 5 columns */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {kpi.label}
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {kpi.value}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {kpi.hint}
              </p>
            </div>
          );
        })}
      </div>

      {/* Row 2: revenue bar chart (8 cols) + occupancy donut (4 cols) */}
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm xl:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">Revenue</h2>
              <p className="text-xs text-muted-foreground">
                Paid bookings by month · last 12 months (IST)
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold text-foreground">
                {formatINR(seriesTotal)}
              </p>
              <p className="text-[11px] text-muted-foreground">12-month total</p>
            </div>
          </div>
          <div className="mt-4">
            <RevenueChart data={stats.revenueSeries} />
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm xl:col-span-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">Occupancy</h2>
            <p className="text-xs text-muted-foreground">
              {RANGE_LABELS[stats.range]} · {stats.occupancy.windowStart} to{" "}
              {stats.occupancy.windowEnd}
            </p>
          </div>
          <div className="mt-4">
            <OccupancyDonut
              occupiedNights={stats.occupancy.occupiedNights}
              availableNights={stats.occupancy.availableNights}
              pct={stats.occupancy.pct}
              periodDays={stats.occupancy.periodDays}
            />
          </div>
        </section>
      </div>

      {/* Row 3: upcoming check-ins (7 cols) + needs attention (5 cols) */}
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-xl border border-border bg-card shadow-sm xl:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Upcoming check-ins
              </h2>
              <p className="text-xs text-muted-foreground">
                Confirmed and held stays checking in from today
              </p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/admin/bookings">
                All bookings
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </Button>
          </div>
          {stats.upcomingCheckIns.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <CalendarClock className="size-5" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-medium text-foreground">
                No upcoming check-ins
              </p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                New confirmed bookings will show up here ahead of arrival.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Guest</TableHead>
                    <TableHead>Listing</TableHead>
                    <TableHead>Check-in</TableHead>
                    <TableHead>Nights</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.upcomingCheckIns.map((checkIn) => (
                    <TableRow key={checkIn.id}>
                      <TableCell>
                        <p className="font-medium text-foreground">
                          {checkIn.guestName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatGuestsLabel({
                            adults: checkIn.adults,
                            children: checkIn.children,
                            infants: checkIn.infants,
                          })}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/admin/listings/${checkIn.listingId}/edit`}
                          className="line-clamp-1 max-w-[180px] font-medium text-foreground hover:text-primary"
                        >
                          {checkIn.listingTitle}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {checkIn.reference}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-foreground">
                        {formatDateIST(checkIn.checkIn)}
                      </TableCell>
                      <TableCell className="text-foreground">
                        {checkIn.nights}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            BOOKING_STATUS_STYLE[checkIn.status] ??
                            "border-border bg-muted text-muted-foreground"
                          }`}
                        >
                          {checkIn.status === "CONFIRMED" ? "Confirmed" : "Pending"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-medium whitespace-nowrap text-foreground">
                        {formatINR(checkIn.totalPaise)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card shadow-sm xl:col-span-5">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-base font-semibold text-foreground">Needs attention</h2>
            <p className="text-xs text-muted-foreground">
              Drafts, missing photos and unpaid holds
            </p>
          </div>
          {stats.needsAttention.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-success/10 text-success">
                <CalendarCheck2 className="size-5" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-medium text-foreground">
                You&apos;re all caught up
              </p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                Nothing needs your attention right now.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {stats.needsAttention.map((item) => {
                const Icon = ATTENTION_ICONS[item.type];
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/40"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {item.title}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.detail}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {stats.needsAttention.length > 0 ? (
            <div className="flex items-center gap-2 border-t border-border px-5 py-3 text-xs text-muted-foreground">
              <CircleAlert className="size-3.5 shrink-0" aria-hidden />
              Drafts are hidden from the public site until published.
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export type { AdminStats };
