import { Phone } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { GuestDirectoryEntry } from "@/lib/admin/guests-calc";
import { formatDateIST, formatINR, formatIndianPhone } from "@/lib/utils";

function initials(name: string, email: string): string {
  const source = name.trim() || email;
  return (
    source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "G"
  );
}

function stayBreakdown(guest: GuestDirectoryEntry): string | null {
  const parts: string[] = [];
  if (guest.upcomingCount > 0) parts.push(`${guest.upcomingCount} upcoming`);
  if (guest.completedCount > 0) parts.push(`${guest.completedCount} completed`);
  if (guest.cancelledCount > 0) parts.push(`${guest.cancelledCount} cancelled`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  GUEST: "Guest",
};

/**
 * Server-rendered guest directory table. One row per guest email aggregated
 * from bookings, joined with registered accounts.
 */
export function GuestsTable({ guests }: { guests: GuestDirectoryEntry[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Guest</TableHead>
          <TableHead>Mobile</TableHead>
          <TableHead>Bookings</TableHead>
          <TableHead className="text-right">Total spent</TableHead>
          <TableHead>Last stay</TableHead>
          <TableHead>Last booked</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {guests.map((guest) => {
          const breakdown = stayBreakdown(guest);
          return (
            <TableRow key={guest.email}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
                  >
                    {initials(guest.name, guest.email)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      <span className="max-w-[180px] truncate" title={guest.name}>
                        {guest.name}
                      </span>
                      {guest.isRegistered ? (
                        <span
                          title={`Registered account${
                            guest.role && ROLE_LABELS[guest.role]
                              ? ` (${ROLE_LABELS[guest.role]})`
                              : ""
                          }`}
                          className="rounded-full border border-primary/20 bg-primary-soft px-1.5 py-0.5 text-[10px] font-medium text-primary"
                        >
                          {guest.role && guest.role !== "GUEST"
                            ? ROLE_LABELS[guest.role]
                            : "Registered"}
                        </span>
                      ) : null}
                    </p>
                    <p
                      className="max-w-[220px] truncate text-xs text-muted-foreground"
                      title={guest.email}
                    >
                      {guest.email}
                    </p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {guest.phone ? (
                  <a
                    href={`tel:${guest.phone}`}
                    className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary hover:underline"
                  >
                    <Phone className="size-3.5" aria-hidden />
                    {formatIndianPhone(guest.phone)}
                  </a>
                ) : (
                  <span className="text-sm text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <p className="text-sm font-medium text-foreground tabular-nums">
                  {guest.bookingsCount}{" "}
                  {guest.bookingsCount === 1 ? "booking" : "bookings"}
                </p>
                {breakdown ? (
                  <p className="text-xs text-muted-foreground">{breakdown}</p>
                ) : null}
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {formatINR(guest.totalSpentPaise)}
                </span>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                {guest.lastStayDate ? formatDateIST(guest.lastStayDate) : "—"}
              </TableCell>
              <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                {formatDateIST(guest.lastBookingAt)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
