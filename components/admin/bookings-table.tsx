"use client";

import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import { BookingDrawer } from "@/components/admin/booking-drawer";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/admin/booking-status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AdminBookingListRow } from "@/lib/admin/bookings";
import { formatDateIST, formatDateRangeIST, formatINR } from "@/lib/utils";

function guestCount(row: AdminBookingListRow): string {
  const paying = row.adults + row.children;
  const base = `${paying} ${paying === 1 ? "guest" : "guests"}`;
  return row.infants > 0
    ? `${base} · ${row.infants} ${row.infants === 1 ? "infant" : "infants"}`
    : base;
}

/**
 * Admin bookings table. Clicking a row (or pressing Enter) opens the booking
 * drawer; mutations inside the drawer refresh the server-rendered rows.
 */
export function BookingsTable({ rows }: { rows: AdminBookingListRow[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  function openRow(row: AdminBookingListRow) {
    setSelectedId(row.id);
  }

  function onRowKeyDown(
    event: KeyboardEvent<HTMLTableRowElement>,
    row: AdminBookingListRow,
  ) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openRow(row);
    }
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Reference</TableHead>
            <TableHead>Guest</TableHead>
            <TableHead>Stay</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Payment</TableHead>
            <TableHead>Booked</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Open</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.id}
              tabIndex={0}
              onClick={() => openRow(row)}
              onKeyDown={(event) => onRowKeyDown(event, row)}
              className="cursor-pointer focus-visible:bg-muted/60 focus-visible:outline-none"
            >
              <TableCell className="whitespace-nowrap">
                <span className="font-mono text-xs font-semibold text-primary">
                  {row.reference}
                </span>
                {row.source === "MANUAL" ? (
                  <span className="mt-1 block w-fit rounded-full border border-primary/20 bg-primary-soft px-1.5 py-0.5 text-[10px] font-medium text-primary">
                    Manual
                  </span>
                ) : null}
              </TableCell>
              <TableCell>
                <p className="max-w-[180px] truncate text-sm font-medium text-foreground">
                  {row.guestName}
                </p>
                <p
                  className="max-w-[180px] truncate text-xs text-muted-foreground"
                  title={row.guestEmail}
                >
                  {row.guestEmail}
                </p>
              </TableCell>
              <TableCell>
                <p
                  className="max-w-[220px] truncate text-sm text-foreground"
                  title={row.listing.title}
                >
                  {row.listing.title}
                </p>
                <p className="text-xs text-muted-foreground">{row.listing.city}</p>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <p className="text-sm text-foreground">
                  {formatDateRangeIST(row.checkIn, row.checkOut)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.nights} {row.nights === 1 ? "night" : "nights"} ·{" "}
                  {guestCount(row)}
                </p>
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {formatINR(row.totalPaise)}
                </span>
              </TableCell>
              <TableCell>
                <BookingStatusBadge status={row.status} />
              </TableCell>
              <TableCell>
                <PaymentStatusBadge status={row.paymentStatus} />
              </TableCell>
              <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                {formatDateIST(row.createdAt)}
              </TableCell>
              <TableCell className="text-right">
                <button
                  type="button"
                  aria-label={`Open booking ${row.reference}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    openRow(row);
                  }}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <BookingDrawer
        bookingId={selectedId}
        onOpenChange={(next) => {
          if (!next) setSelectedId(null);
        }}
        onUpdated={() => router.refresh()}
      />
    </>
  );
}
