"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MonthlyRevenuePoint, OccupancySummary } from "@/lib/admin/stats-calc";
import { formatINR } from "@/lib/utils";

/** Convert paise to compact Indian rupee notation for axis ticks (₹5k, ₹1.2L). */
export function compactRupees(paise: number): string {
  const rupees = Math.max(0, paise) / 100;
  if (rupees >= 1_00_00_000) return `₹${(rupees / 1_00_00_000).toFixed(1)}Cr`;
  if (rupees >= 1_00_000) return `₹${(rupees / 1_00_000).toFixed(1)}L`;
  if (rupees >= 1_000) return `₹${Math.round(rupees / 1000)}k`;
  return `₹${Math.round(rupees)}`;
}

type RevenueTooltipItem = { payload?: MonthlyRevenuePoint };

function RevenueTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly RevenueTooltipItem[];
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-foreground">{point.period}</p>
      <p className="mt-1 text-muted-foreground">
        Revenue{" "}
        <span className="font-semibold text-foreground">
          {formatINR(point.revenuePaise)}
        </span>
      </p>
      <p className="text-muted-foreground">
        {point.bookings} paid booking{point.bookings === 1 ? "" : "s"}
      </p>
    </div>
  );
}

/** Monthly revenue bar chart (last 12 months, IST buckets). */
export function RevenueChart({ data }: { data: MonthlyRevenuePoint[] }) {
  const hasRevenue = data.some((point) => point.revenuePaise > 0);

  if (!hasRevenue) {
    return (
      <div className="flex h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 text-center">
        <p className="text-sm font-medium text-foreground">No paid bookings yet</p>
        <p className="mt-1 max-w-xs text-xs text-muted-foreground">
          Revenue from confirmed, paid bookings will appear here month by month.
        </p>
      </div>
    );
  }

  return (
    <div role="img" className="h-[260px] w-full" aria-label="Monthly revenue chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 4, left: -8, bottom: 0 }}
          barCategoryGap="24%"
        >
          <CartesianGrid
            vertical={false}
            stroke="var(--color-border)"
            strokeDasharray="3 3"
          />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={52}
            tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
            tickFormatter={(value) => compactRupees(Number(value) || 0)}
          />
          <Tooltip
            cursor={{ fill: "var(--color-muted)", opacity: 0.6 }}
            content={(props) => (
              <RevenueTooltip
                active={props.active}
                payload={props.payload as unknown as RevenueTooltipItem[] | undefined}
              />
            )}
          />
          <Bar
            dataKey="revenuePaise"
            name="Revenue"
            fill="var(--color-chart-1)"
            radius={[6, 6, 0, 0]}
            maxBarSize={30}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Occupancy donut with the percentage in the centre. */
export function OccupancyDonut({
  occupiedNights,
  availableNights,
  pct,
  periodDays,
}: Pick<OccupancySummary, "occupiedNights" | "availableNights" | "pct"> & {
  periodDays: number;
}) {
  const hasCapacity = availableNights > 0;
  const occupiedValue = hasCapacity ? Math.min(occupiedNights, availableNights) : 0;
  const openValue = hasCapacity ? Math.max(0, availableNights - occupiedValue) : 1;
  const data = hasCapacity
    ? [
        { name: "Occupied", value: occupiedValue },
        { name: "Open", value: openValue },
      ]
    : [{ name: "Open", value: 1 }];
  const showGap = hasCapacity && occupiedValue > 0 && openValue > 0;

  return (
    <div>
      <div className="relative mx-auto h-[190px] w-full max-w-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="72%"
              outerRadius="94%"
              startAngle={90}
              endAngle={-270}
              stroke="none"
              paddingAngle={showGap ? 2 : 0}
              isAnimationActive={false}
            >
              {hasCapacity ? (
                [
                  <Cell key="occupied" fill="var(--color-chart-1)" />,
                  <Cell key="open" fill="var(--color-muted)" />,
                ]
              ) : (
                <Cell key="empty" fill="var(--color-muted)" />
              )}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-4xl leading-none text-foreground">
            {pct}%
          </span>
          <span className="mt-1 text-xs text-muted-foreground">occupied</span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-center">
        <div className="rounded-lg bg-muted/50 px-3 py-2">
          <dt className="flex items-center justify-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            <span className="size-2 rounded-full bg-chart-1" aria-hidden />
            Booked
          </dt>
          <dd className="mt-0.5 text-sm font-semibold text-foreground">
            {occupiedNights} night{occupiedNights === 1 ? "" : "s"}
          </dd>
        </div>
        <div className="rounded-lg bg-muted/50 px-3 py-2">
          <dt className="flex items-center justify-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            <span className="size-2 rounded-full bg-muted-foreground/30" aria-hidden />
            Window
          </dt>
          <dd className="mt-0.5 text-sm font-semibold text-foreground">
            {periodDays} day{periodDays === 1 ? "" : "s"}
          </dd>
        </div>
      </dl>
      {!hasCapacity ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Publish a listing to start tracking occupancy.
        </p>
      ) : null}
    </div>
  );
}
