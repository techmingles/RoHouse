"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Ban,
  Building2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileDown,
  Loader2,
  Plus,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { BookingDrawer } from "@/components/admin/booking-drawer";
import { handleAdminError } from "@/components/admin/errors";
import { ManualBookingDialog } from "@/components/admin/manual-booking-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminFetch } from "@/lib/admin/client";
import type {
  AdminCalendarResult,
  CalendarBlockItem,
  CalendarBookingItem,
} from "@/lib/admin/calendar";
import {
  calendarRangeLabel,
  clipRangeToWindow,
  monthStartIso,
  nextCalendarMonth,
  nextMonthStartIso,
  prevCalendarMonth,
  rangesOverlap,
} from "@/lib/admin/calendar-calc";
import {
  addDays,
  MONTH_NAMES,
  weekdayIndexMonday,
  WEEKDAY_LABELS_MON,
} from "@/lib/calendar";
import {
  adminCalendarHref,
  type BlockReasonValue,
} from "@/lib/validation/admin-bookings";
import { cn, formatDateIST, formatDateRangeIST } from "@/lib/utils";

const LEFT_COL_PX = 224;
const DAY_COL_PX = 36;

const BLOCK_REASON_LABELS: Record<BlockReasonValue, string> = {
  BLOCK: "Blocked",
  MAINTENANCE: "Maintenance",
  OWNER_STAY: "Owner stay",
};

const BLOCK_REASON_OPTIONS: BlockReasonValue[] = ["BLOCK", "MAINTENANCE", "OWNER_STAY"];

const STRIPE_WARNING =
  "repeating-linear-gradient(135deg, rgba(255,255,255,0.28) 0, rgba(255,255,255,0.28) 3px, transparent 3px, transparent 7px)";
const STRIPE_BLOCK =
  "repeating-linear-gradient(135deg, var(--color-muted-foreground) 0, var(--color-muted-foreground) 1px, transparent 1px, transparent 6px)";

const ICON_LINK =
  "inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

type Selection = { listingId: string; anchor: number; focus: number };

/** Map a half-open range to day-column indices within the visible window. */
function toColumns(
  startDate: string,
  endDate: string,
  days: string[],
  windowFrom: string,
  windowTo: string,
): { start: number; end: number } | null {
  if (days.length === 0) return null;
  const clipped = clipRangeToWindow(startDate, endDate, windowFrom, windowTo);
  if (!clipped) return null;
  const start = days.indexOf(clipped.startDate);
  const end =
    clipped.endDate === windowTo ? days.length : days.indexOf(clipped.endDate);
  if (start < 0 || end <= start) return null;
  return { start, end };
}

/**
 * Admin availability calendar board: one row per stay, one column per IST day.
 * Drag across days (or use arrow keys + Enter) to select a range, then block
 * dates, unblock, open an overlapping booking or create a manual booking.
 * Conflicts are pre-checked on the client and enforced again by the server.
 */
export function CalendarBoard({
  calendar,
  listingId,
}: {
  calendar: AdminCalendarResult;
  listingId: string;
}) {
  const router = useRouter();
  const { days, from, to, rows } = calendar;

  const [selection, setSelection] = useState<Selection | null>(null);
  const [focusCell, setFocusCell] = useState({ row: 0, col: 0 });
  const dragRef = useRef<{ listingId: string } | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const [blockReason, setBlockReason] = useState<BlockReasonValue>("BLOCK");
  const [blockNote, setBlockNote] = useState("");
  const [blocking, setBlocking] = useState(false);
  const [unblocking, setUnblocking] = useState(false);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualDates, setManualDates] = useState({
    listingId: "",
    checkIn: "",
    checkOut: "",
  });
  const [drawerBookingId, setDrawerBookingId] = useState<string | null>(null);

  // Track drag-select across cells (mouse, pen and touch via elementFromPoint).
  useEffect(() => {
    function handleMove(event: PointerEvent) {
      const drag = dragRef.current;
      if (!drag) return;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const cell =
        target instanceof Element
          ? target.closest<HTMLElement>("[data-calendar-cell]")
          : null;
      if (!cell || cell.dataset.listingId !== drag.listingId) return;
      const dayIndex = Number(cell.dataset.dayIndex);
      if (!Number.isInteger(dayIndex)) return;
      setSelection((current) =>
        current && current.listingId === drag.listingId && current.focus !== dayIndex
          ? { ...current, focus: dayIndex }
          : current,
      );
    }
    function handleUp() {
      dragRef.current = null;
    }
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, []);

  const rowData = useMemo(
    () =>
      rows.map((row) => {
        const bookingByDay = new Map<number, CalendarBookingItem>();
        for (const booking of row.bookings) {
          const cols = toColumns(booking.checkIn, booking.checkOut, days, from, to);
          if (!cols) continue;
          for (let index = cols.start; index < cols.end; index += 1) {
            bookingByDay.set(index, booking);
          }
        }
        const blockByDay = new Map<number, CalendarBlockItem>();
        for (const block of row.blocks) {
          const cols = toColumns(block.startDate, block.endDate, days, from, to);
          if (!cols) continue;
          for (let index = cols.start; index < cols.end; index += 1) {
            blockByDay.set(index, block);
          }
        }
        return { row, bookingByDay, blockByDay };
      }),
    [rows, days, from, to],
  );

  const selectedRow = selection
    ? (rows.find((row) => row.listing.id === selection.listingId) ?? null)
    : null;
  const bounds = selection
    ? {
        lo: Math.min(selection.anchor, selection.focus),
        hi: Math.max(selection.anchor, selection.focus),
      }
    : null;
  const selectionStartDay = bounds ? days[bounds.lo] : undefined;
  const selectionEndDay = bounds ? days[bounds.hi] : undefined;
  const selectionRange =
    bounds && selectionStartDay && selectionEndDay
      ? {
          startDate: selectionStartDay,
          endDate: addDays(selectionEndDay, 1),
          nights: bounds.hi - bounds.lo + 1,
        }
      : null;

  const overlappingBookings =
    selectedRow && selectionRange
      ? selectedRow.bookings.filter((booking) =>
          rangesOverlap(
            { startDate: booking.checkIn, endDate: booking.checkOut },
            selectionRange,
          ),
        )
      : [];
  const overlappingBlocks =
    selectedRow && selectionRange
      ? selectedRow.blocks.filter((block) =>
          rangesOverlap(
            { startDate: block.startDate, endDate: block.endDate },
            selectionRange,
          ),
        )
      : [];
  const firstOverlappingBooking = overlappingBookings[0];
  const firstOverlappingBlock = overlappingBlocks[0];

  // Keep roving focus inside the grid when rows / columns change.
  const activeFocus = {
    row: Math.min(focusCell.row, Math.max(0, rowData.length - 1)),
    col: Math.min(focusCell.col, Math.max(0, days.length - 1)),
  };

  const windowLabel = calendarRangeLabel(from, to);
  const monthStart = monthStartIso(calendar.today);
  const monthEnd = nextMonthStartIso(monthStart);
  const isCurrentMonth = from === monthStart && to === monthEnd;
  const prevHref = adminCalendarHref({ ...prevCalendarMonth(from), listingId });
  const nextHref = adminCalendarHref({ ...nextCalendarMonth(from), listingId });
  const todayHref = adminCalendarHref({
    from: monthStart,
    to: monthEnd,
    listingId,
  });

  function moveFocus(rowIndex: number, colIndex: number) {
    const nextListingId = rowData[rowIndex]?.row.listing.id;
    if (!nextListingId || colIndex < 0 || colIndex >= days.length) return;
    setFocusCell({ row: rowIndex, col: colIndex });
    const selector = `[data-calendar-cell][data-listing-id="${nextListingId}"][data-day-index="${colIndex}"]`;
    gridRef.current?.querySelector<HTMLElement>(selector)?.focus();
  }

  function handleCellKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    rowIndex: number,
    colIndex: number,
  ) {
    let nextRow = rowIndex;
    let nextCol = colIndex;
    switch (event.key) {
      case "ArrowLeft":
        nextCol = Math.max(0, colIndex - 1);
        break;
      case "ArrowRight":
        nextCol = Math.min(days.length - 1, colIndex + 1);
        break;
      case "ArrowUp":
        nextRow = Math.max(0, rowIndex - 1);
        break;
      case "ArrowDown":
        nextRow = Math.min(rowData.length - 1, rowIndex + 1);
        break;
      case "Home":
        nextCol = 0;
        break;
      case "End":
        nextCol = days.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    moveFocus(nextRow, nextCol);
  }

  function handleCellPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    listingIdValue: string,
    rowIndex: number,
    colIndex: number,
  ) {
    if (event.button !== 0) return;
    dragRef.current = { listingId: listingIdValue };
    setSelection({ listingId: listingIdValue, anchor: colIndex, focus: colIndex });
    setFocusCell({ row: rowIndex, col: colIndex });
  }

  function clearSelection() {
    dragRef.current = null;
    setSelection(null);
  }

  async function handleBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRow || !selectionRange || blocking) return;
    if (firstOverlappingBooking) {
      toast.error(
        `Those dates overlap booking ${firstOverlappingBooking.reference}. Cancel or move it first.`,
      );
      return;
    }
    if (firstOverlappingBlock) {
      toast.error("Those dates overlap an existing block. Unblock it first.");
      return;
    }
    setBlocking(true);
    try {
      await adminFetch(`/api/admin/listings/${selectedRow.listing.id}/blocks`, {
        method: "POST",
        body: {
          startDate: selectionRange.startDate,
          endDate: selectionRange.endDate,
          reason: blockReason,
          note: blockNote.trim() || undefined,
        },
      });
      toast.success("Dates blocked.", {
        description: `${selectedRow.listing.title} · ${formatDateRangeIST(
          selectionRange.startDate,
          selectionRange.endDate,
        )}`,
      });
      setBlockNote("");
      setBlockReason("BLOCK");
      clearSelection();
      router.refresh();
    } catch (error) {
      handleAdminError(error, router, "/admin/calendar");
    } finally {
      setBlocking(false);
    }
  }

  async function handleUnblock(blocks: CalendarBlockItem[]) {
    if (unblocking || blocks.length === 0) return;
    setUnblocking(true);
    try {
      for (const block of blocks) {
        await adminFetch(`/api/admin/blocks/${block.id}`, { method: "DELETE" });
      }
      toast.success(
        blocks.length === 1
          ? "Dates unblocked."
          : `${blocks.length} blocks removed — dates unblocked.`,
      );
      clearSelection();
      router.refresh();
    } catch (error) {
      handleAdminError(error, router, "/admin/calendar");
    } finally {
      setUnblocking(false);
    }
  }

  function openManualBooking() {
    if (!selectedRow || !selectionRange) return;
    setManualDates({
      listingId: selectedRow.listing.id,
      checkIn: selectionRange.startDate,
      checkOut: selectionRange.endDate,
    });
    setManualOpen(true);
  }

  const gridMinWidth = LEFT_COL_PX + days.length * DAY_COL_PX;

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {/* Window navigation + listing filter */}
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Link
              href={prevHref}
              scroll={false}
              aria-label="Previous month"
              className={ICON_LINK}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <h2 className="min-w-[9.5rem] text-center text-sm font-semibold text-foreground">
              {windowLabel}
            </h2>
            <Link
              href={nextHref}
              scroll={false}
              aria-label="Next month"
              className={ICON_LINK}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Link>
            <Link
              href={todayHref}
              scroll={false}
              aria-current={isCurrentMonth ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 px-3",
                isCurrentMonth && "border-primary/40 bg-primary-soft text-primary",
              )}
            >
              Today
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Label
              htmlFor="calendar-listing-filter"
              className="text-xs font-medium text-muted-foreground"
            >
              Stay
            </Label>
            <Select
              value={listingId || "ALL"}
              onValueChange={(value) =>
                router.push(
                  adminCalendarHref({
                    from,
                    to,
                    listingId: value === "ALL" ? "" : value,
                  }),
                  { scroll: false },
                )
              }
            >
              <SelectTrigger
                id="calendar-listing-filter"
                className="h-9 w-[240px] border-input bg-transparent text-sm"
              >
                <SelectValue placeholder="All stays" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All stays</SelectItem>
                {calendar.listings.map((listing) => (
                  <SelectItem key={listing.id} value={listing.id}>
                    {listing.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-sm bg-success" aria-hidden />
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-5 rounded-sm bg-warning"
              style={{ backgroundImage: STRIPE_WARNING }}
              aria-hidden
            />
            Pending hold
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-5 rounded-sm border border-dashed border-muted-foreground/60 bg-muted"
              style={{ backgroundImage: STRIPE_BLOCK, backgroundSize: "5px 5px" }}
              aria-hidden
            />
            Blocked
          </span>
          <span className="ml-auto hidden text-[11px] sm:inline">
            Drag across days to select · arrow keys to move · Enter to select
          </span>
        </div>

        {/* Selection action bar */}
        {selection && selectedRow && selectionRange && bounds ? (
          <div className="flex flex-col gap-3 border-b border-primary/20 bg-primary-soft/60 px-4 py-3 xl:flex-row xl:flex-wrap xl:items-center">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {selectedRow.listing.title}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatDateRangeIST(selectionRange.startDate, selectionRange.endDate)} ·{" "}
                {selectionRange.nights}{" "}
                {selectionRange.nights === 1 ? "night" : "nights"}
                {firstOverlappingBooking
                  ? ` · overlaps ${firstOverlappingBooking.reference}`
                  : firstOverlappingBlock
                    ? " · overlaps blocked dates"
                    : " · available"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {firstOverlappingBooking ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setDrawerBookingId(firstOverlappingBooking.id)}
                >
                  <Eye className="size-4" aria-hidden />
                  View booking {firstOverlappingBooking.reference}
                </Button>
              ) : null}

              {firstOverlappingBlock ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleUnblock(overlappingBlocks)}
                  disabled={unblocking}
                >
                  {unblocking ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Unlock className="size-4" aria-hidden />
                  )}
                  Unblock dates
                </Button>
              ) : null}

              {overlappingBookings.length === 0 && overlappingBlocks.length === 0 ? (
                <>
                  <Button type="button" size="sm" onClick={openManualBooking}>
                    <Plus className="size-4" aria-hidden />
                    New booking
                  </Button>
                  <form
                    onSubmit={handleBlock}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Select
                      value={blockReason}
                      onValueChange={(value) =>
                        setBlockReason(value as BlockReasonValue)
                      }
                    >
                      <SelectTrigger
                        aria-label="Block reason"
                        className="h-8 w-[136px] border-input bg-card text-sm"
                      >
                        <SelectValue placeholder="Reason" />
                      </SelectTrigger>
                      <SelectContent>
                        {BLOCK_REASON_OPTIONS.map((option) => (
                          <SelectItem key={option} value={option}>
                            {BLOCK_REASON_LABELS[option]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      value={blockNote}
                      onChange={(event) => setBlockNote(event.target.value)}
                      placeholder="Note (optional)"
                      aria-label="Block note"
                      maxLength={300}
                      className="h-8 w-[170px] bg-card text-sm"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      disabled={blocking}
                      className="border-primary/30 text-primary hover:bg-primary-soft"
                    >
                      {blocking ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Ban className="size-4" aria-hidden />
                      )}
                      Block dates
                    </Button>
                  </form>
                </>
              ) : null}

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={clearSelection}
                aria-label="Clear selection"
                className="px-2 text-muted-foreground"
              >
                <X className="size-4" aria-hidden />
                Clear
              </Button>
            </div>
          </div>
        ) : null}

        {/* Grid */}
        <div className="overflow-x-auto">
          <div
            ref={gridRef}
            aria-label="Availability calendar"
            style={{ minWidth: `${gridMinWidth}px` }}
          >
            {/* Header row */}
            <div
              className="grid border-b border-border bg-card"
              style={{
                gridTemplateColumns: `${LEFT_COL_PX}px minmax(0, 1fr)`,
              }}
            >
              <div className="sticky left-0 z-30 flex items-center border-r border-border bg-card px-3 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Stay
              </div>
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `repeat(${days.length}, minmax(${DAY_COL_PX}px, 1fr))`,
                }}
              >
                {days.map((day) => {
                  const isToday = day === calendar.today;
                  const weekday = WEEKDAY_LABELS_MON[weekdayIndexMonday(day)];
                  const dayNumber = Number(day.slice(8, 10));
                  const monthShort = monthShortLabel(day);
                  const showMonth = day.endsWith("-01");
                  return (
                    <div
                      key={day}
                      className={cn(
                        "flex h-12 flex-col items-center justify-center border-r border-border/60 text-[11px] leading-tight last:border-r-0",
                        isToday
                          ? "bg-primary-soft text-primary"
                          : "text-muted-foreground",
                      )}
                    >
                      <span className="font-medium">{weekday}</span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          isToday ? "text-primary" : "text-foreground",
                        )}
                      >
                        {showMonth ? `${dayNumber} ${monthShort}` : dayNumber}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Listing rows */}
            {rowData.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <span className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Building2 className="size-5" aria-hidden />
                </span>
                <p className="mt-3 text-sm font-medium text-foreground">
                  No stays to show
                </p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  {listingId
                    ? "This stay is archived or no longer exists. Choose another stay or clear the filter."
                    : "Create a stay first — it will appear here with its bookings and blocked dates."}
                </p>
              </div>
            ) : (
              rowData.map(({ row, bookingByDay, blockByDay }, rowIndex) => {
                const listing = row.listing;
                const area = [listing.neighborhood, listing.city]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <div
                    key={listing.id}
                    className="grid border-b border-border last:border-b-0"
                    style={{
                      gridTemplateColumns: `${LEFT_COL_PX}px minmax(0, 1fr)`,
                    }}
                  >
                    {/* Listing cell */}
                    <div className="sticky left-0 z-20 flex items-center gap-2 border-r border-border bg-card px-3 py-2">
                      <div className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                        {listing.cover ? (
                          <Image
                            src={listing.cover.url}
                            alt={listing.cover.alt ?? ""}
                            fill
                            sizes="32px"
                            className="object-cover"
                            unoptimized
                          />
                        ) : (
                          <Building2
                            className="size-4 text-muted-foreground"
                            aria-hidden
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-xs font-semibold text-foreground"
                          title={listing.title}
                        >
                          {listing.title}
                        </p>
                        <p
                          className="flex items-center gap-1 truncate text-[11px] text-muted-foreground"
                          title={area}
                        >
                          {listing.status !== "PUBLISHED" ? (
                            <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                              {listing.status === "DRAFT" ? "Draft" : listing.status}
                            </span>
                          ) : null}
                          <span className="truncate">{area}</span>
                        </p>
                      </div>
                      <a
                        href={`/api/admin/listings/${listing.id}/ical`}
                        title="Download .ics availability feed"
                        aria-label={`Download .ics for ${listing.title}`}
                        className={cn(
                          ICON_LINK,
                          "size-7 shrink-0 border-transparent bg-transparent hover:border-border",
                        )}
                      >
                        <FileDown className="size-3.5" aria-hidden />
                      </a>
                    </div>

                    {/* Days + bars */}
                    <div className="relative">
                      {/* Bars overlay */}
                      <div className="pointer-events-none absolute inset-0 z-10">
                        {row.bookings.map((booking) => {
                          const cols = toColumns(
                            booking.checkIn,
                            booking.checkOut,
                            days,
                            from,
                            to,
                          );
                          if (!cols) return null;
                          const pending = booking.status === "PENDING";
                          const title = `${booking.reference} · ${booking.guestName} · ${
                            pending ? "Pending hold" : "Confirmed"
                          } · ${formatDateRangeIST(booking.checkIn, booking.checkOut)}`;
                          return (
                            <div
                              key={`booking-${booking.id}`}
                              title={title}
                              className="absolute top-1/2 -translate-y-1/2"
                              style={{
                                left: `${(cols.start / days.length) * 100}%`,
                                width: `${((cols.end - cols.start) / days.length) * 100}%`,
                              }}
                            >
                              <div
                                className={cn(
                                  "mx-0.5 flex h-7 items-center overflow-hidden rounded-md px-1.5 text-[11px] font-semibold whitespace-nowrap text-white shadow-sm",
                                  pending ? "bg-warning" : "bg-success",
                                )}
                                style={
                                  pending
                                    ? { backgroundImage: STRIPE_WARNING }
                                    : undefined
                                }
                              >
                                <span className="truncate">
                                  {booking.reference}
                                  {cols.end - cols.start > 2
                                    ? ` · ${booking.guestName}`
                                    : ""}
                                </span>
                              </div>
                            </div>
                          );
                        })}

                        {row.blocks.map((block) => {
                          const cols = toColumns(
                            block.startDate,
                            block.endDate,
                            days,
                            from,
                            to,
                          );
                          if (!cols) return null;
                          const label = BLOCK_REASON_LABELS[block.reason];
                          const title = `Blocked · ${label}${
                            block.note ? ` · ${block.note}` : ""
                          } · ${formatDateRangeIST(block.startDate, block.endDate)}`;
                          return (
                            <div
                              key={`block-${block.id}`}
                              title={title}
                              className="absolute top-1/2 -translate-y-1/2"
                              style={{
                                left: `${(cols.start / days.length) * 100}%`,
                                width: `${((cols.end - cols.start) / days.length) * 100}%`,
                              }}
                            >
                              <div
                                className="mx-0.5 flex h-7 items-center overflow-hidden rounded-md border border-dashed border-muted-foreground/60 bg-muted px-1.5 text-[11px] font-semibold whitespace-nowrap text-muted-foreground"
                                style={{
                                  backgroundImage: STRIPE_BLOCK,
                                  backgroundSize: "5px 5px",
                                }}
                              >
                                <span className="truncate">{label}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Day cells */}
                      <div
                        className="grid h-full"
                        style={{
                          gridTemplateColumns: `repeat(${days.length}, minmax(${DAY_COL_PX}px, 1fr))`,
                        }}
                      >
                        {days.map((day, dayIndex) => {
                          const booking = bookingByDay.get(dayIndex);
                          const block = blockByDay.get(dayIndex);
                          const isSelected =
                            selection?.listingId === listing.id &&
                            bounds !== null &&
                            dayIndex >= bounds.lo &&
                            dayIndex <= bounds.hi;
                          const isTabStop =
                            rowIndex === activeFocus.row &&
                            dayIndex === activeFocus.col;
                          const statusLabel = block
                            ? `Blocked, ${BLOCK_REASON_LABELS[block.reason]}`
                            : booking
                              ? `${
                                  booking.status === "PENDING"
                                    ? "Pending hold"
                                    : "Confirmed booking"
                                } ${booking.reference}, ${booking.guestName}`
                              : "Available";
                          const ariaLabel = `${formatDateIST(day, "long")}: ${statusLabel}`;
                          return (
                            <button
                              key={`${listing.id}-${day}`}
                              type="button"
                              data-calendar-cell=""
                              data-listing-id={listing.id}
                              data-day-index={dayIndex}
                              tabIndex={isTabStop ? 0 : -1}
                              aria-label={ariaLabel}
                              aria-pressed={isSelected}
                              onPointerDown={(event) =>
                                handleCellPointerDown(
                                  event,
                                  listing.id,
                                  rowIndex,
                                  dayIndex,
                                )
                              }
                              onClick={(event) => {
                                // Mouse / touch clicks are handled on pointerdown;
                                // keyboard and assistive-tech clicks have detail 0.
                                if (event.detail > 0) return;
                                setSelection({
                                  listingId: listing.id,
                                  anchor: dayIndex,
                                  focus: dayIndex,
                                });
                              }}
                              onKeyDown={(event) =>
                                handleCellKeyDown(event, rowIndex, dayIndex)
                              }
                              onFocus={() => {
                                if (
                                  focusCell.row !== rowIndex ||
                                  focusCell.col !== dayIndex
                                ) {
                                  setFocusCell({ row: rowIndex, col: dayIndex });
                                }
                              }}
                              className={cn(
                                "relative h-14 cursor-pointer border-r border-border/50 transition-colors last:border-r-0 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                                block
                                  ? "bg-muted"
                                  : booking?.status === "PENDING"
                                    ? "bg-warning/10"
                                    : booking
                                      ? "bg-success/10"
                                      : "bg-card hover:bg-muted/60",
                                isSelected && "ring-2 ring-primary ring-inset",
                              )}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <ManualBookingDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        listings={calendar.listings}
        initialListingId={manualDates.listingId}
        initialCheckIn={manualDates.checkIn}
        initialCheckOut={manualDates.checkOut}
        onCreated={() => {
          clearSelection();
          router.refresh();
        }}
      />

      <BookingDrawer
        bookingId={drawerBookingId}
        onOpenChange={(next) => {
          if (!next) setDrawerBookingId(null);
        }}
        onUpdated={() => router.refresh()}
      />
    </>
  );
}

function monthShortLabel(isoDate: string): string {
  const monthIndex = Number(isoDate.slice(5, 7)) - 1;
  return (MONTH_NAMES[monthIndex] ?? "").slice(0, 3);
}
