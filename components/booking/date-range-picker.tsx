"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import {
  cn,
  formatDateRangeIST,
  formatDateIST,
  formatINR,
  nightsBetween,
} from "@/lib/utils";
import {
  WEEKDAY_LABELS_MON,
  addDays,
  addMonths,
  datesInMonth,
  firstWeekdayMonday,
  monthKeyOf,
  monthLabel,
  todayIsoIST,
} from "@/lib/calendar";
import { useBooking } from "@/components/booking/booking-context";

type ApiCalendarDay =
  | { date: string; available: true; pricePaise: number; override?: true }
  | {
      date: string;
      available: false;
      reason: "BOOKED" | "BLOCKED" | "PAST" | "ADVANCE_NOTICE";
    };

type ApiAvailability = {
  listingId: string;
  from: string;
  to: string;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  days: ApiCalendarDay[];
};

type MonthData = {
  dayMap: Map<string, ApiCalendarDay>;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
};

const subscribeNoop = () => () => {};

const REASON_LABEL: Record<string, string> = {
  BOOKED: "unavailable, booked",
  BLOCKED: "unavailable, blocked",
  PAST: "unavailable, past date",
  ADVANCE_NOTICE: "unavailable, not yet bookable",
};

function dayAriaLabel(date: string, info: ApiCalendarDay | undefined): string {
  const base = formatDateIST(date, "long");
  if (!info) return `${base}, loading`;
  if (!info.available) return `${base}, ${REASON_LABEL[info.reason] ?? "unavailable"}`;
  return `${base}, available, ${formatINR(info.pricePaise)} per night`;
}

/**
 * Read-only availability calendar fed by GET /api/listings/:id/availability.
 * Keyboard: arrows move by day/week, PgUp/PgDn change month, Enter/Space selects.
 */
export function DateRangePicker({
  listingId,
  className,
}: {
  listingId: string;
  className?: string;
}) {
  const { selection, selectDate, clearDates } = useBooking();
  // Resolve "today" on the client only (server snapshot is null â†’ no clock at prerender).
  const today = useSyncExternalStore(
    subscribeNoop,
    () => todayIsoIST(),
    () => null,
  );
  const [monthOverride, setMonthOverride] = useState<string | null>(null);
  const month = monthOverride ?? (today ? monthKeyOf(today) : null);
  const [cache, setCache] = useState<Record<string, MonthData>>({});
  const [error, setError] = useState<{ month: string; message: string } | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [focusedDate, setFocusedDate] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef(false);

  const errorMessage = month && error?.month === month ? error.message : null;

  const changeMonth = useCallback(
    (delta: number) => {
      setFocusedDate(null);
      setMonthOverride((current) => {
        const base = current ?? month;
        return base ? addMonths(base, delta) : base;
      });
    },
    [month],
  );

  useEffect(() => {
    if (!month || cache[month]) return;
    const controller = new AbortController();
    const dates = datesInMonth(month);
    const first = dates[0];
    const last = dates[dates.length - 1];
    if (!first || !last) return;
    const from = first;
    const to = addDays(last, 1);

    fetch(
      `/api/listings/${encodeURIComponent(listingId)}/availability?from=${from}&to=${to}`,
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (response) => {
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          throw new Error(body?.error?.message ?? "Could not load availability.");
        }
        return (await response.json()) as ApiAvailability;
      })
      .then((data) => {
        setCache((previous) => ({
          ...previous,
          [month]: {
            dayMap: new Map(data.days.map((day) => [day.date, day])),
            minNights: data.minNights,
            maxNights: data.maxNights,
            advanceNoticeDays: data.advanceNoticeDays,
          },
        }));
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError({
          month,
          message:
            cause instanceof Error ? cause.message : "Could not load availability.",
        });
      });

    return () => controller.abort();
  }, [month, cache, listingId, retryToken]);

  const data = month ? cache[month] : undefined;
  const isLoading = Boolean(month) && !data && !errorMessage;

  const cells = useMemo(() => {
    if (!month) return [];
    const dates = datesInMonth(month);
    const leading = firstWeekdayMonday(month);
    const grid: Array<string | null> = [
      ...Array.from({ length: leading }, () => null),
      ...dates,
    ];
    while (grid.length % 7 !== 0) grid.push(null);
    return grid;
  }, [month]);

  const weeks: Array<Array<string | null>> = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }

  const currentMonth = today ? monthKeyOf(today) : null;
  const canGoPrev = Boolean(month && currentMonth && month > currentMonth);
  const defaultTabStop = useMemo(() => {
    if (!data) return null;
    const dates = Array.from(data.dayMap.values());
    return dates.find((day) => day.available)?.date ?? null;
  }, [data]);
  const tabStopDate =
    focusedDate && month && monthKeyOf(focusedDate) === month
      ? focusedDate
      : defaultTabStop;

  useEffect(() => {
    if (!pendingFocusRef.current || !focusedDate) return;
    const button = gridRef.current?.querySelector<HTMLButtonElement>(
      `[data-date="${focusedDate}"]`,
    );
    if (button) {
      button.focus();
      pendingFocusRef.current = false;
    }
  }, [focusedDate, month, cache, data]);

  function moveFocus(date: string) {
    const targetMonth = monthKeyOf(date);
    if (targetMonth !== month) setMonthOverride(targetMonth);
    pendingFocusRef.current = true;
    setFocusedDate(date);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const date = target.dataset.date;
    if (!date) return;

    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        moveFocus(addDays(date, -1));
        break;
      case "ArrowRight":
        event.preventDefault();
        moveFocus(addDays(date, 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        moveFocus(addDays(date, -7));
        break;
      case "ArrowDown":
        event.preventDefault();
        moveFocus(addDays(date, 7));
        break;
      case "PageUp":
        event.preventDefault();
        changeMonth(-1);
        break;
      case "PageDown":
        event.preventDefault();
        changeMonth(1);
        break;
      default:
        break;
    }
  }

  const nights =
    selection.checkIn && selection.checkOut
      ? nightsBetween(selection.checkIn, selection.checkOut)
      : null;

  return (
    <div className={className}>
      {/* Header: month navigation + selection summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            disabled={!canGoPrev}
            aria-label="Previous month"
            className="flex size-9 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <p
            className="min-w-36 text-center text-base font-semibold"
            aria-live="polite"
          >
            {month ? monthLabel(month) : "Loadingâ€¦"}
          </p>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="Next month"
            className="flex size-9 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
        {data && (
          <p className="text-sm text-muted-foreground">
            Minimum stay: {data.minNights} {data.minNights === 1 ? "night" : "nights"}
          </p>
        )}
      </div>

      {/* Selection status */}
      <div className="mt-3 flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm">
        {selection.checkIn && selection.checkOut ? (
          <>
            <p className="font-medium text-foreground">
              {formatDateRangeIST(selection.checkIn, selection.checkOut)}
              {" Â· "}
              {nights} {nights === 1 ? "night" : "nights"}
            </p>
            <button
              type="button"
              onClick={clearDates}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Clear dates
            </button>
          </>
        ) : selection.checkIn ? (
          <>
            <p className="text-muted-foreground">
              Check-in {formatDateIST(selection.checkIn)} â€” now pick a check-out date.
            </p>
            <button
              type="button"
              onClick={clearDates}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Clear dates
            </button>
          </>
        ) : (
          <p className="text-muted-foreground">
            Select your check-in and check-out dates.
          </p>
        )}
      </div>

      {/* Calendar body */}
      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex flex-col items-start gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm"
        >
          <p className="text-foreground">
            We couldn&apos;t load this calendar. {errorMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setRetryToken((token) => token + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            <RotateCw className="size-3.5" aria-hidden />
            Try again
          </button>
        </div>
      ) : isLoading || !month ? (
        <div className="mt-4" role="status" aria-label="Loading availability">
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }, (_, index) => (
              <div
                key={index}
                className="aspect-square animate-pulse rounded-lg bg-muted"
              />
            ))}
          </div>
        </div>
      ) : (
        <div
          ref={gridRef}
          role="grid"
          aria-label={`Availability for ${monthLabel(month)}`}
          onKeyDown={handleKeyDown}
          className="mt-4"
        >
          <div role="row" className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS_MON.map((label) => (
              <div
                key={label}
                role="columnheader"
                className="pb-1 text-center text-xs font-medium text-muted-foreground"
              >
                {label}
              </div>
            ))}
          </div>
          {weeks.map((week, weekIndex) => (
            <div key={weekIndex} role="row" className="mt-1 grid grid-cols-7 gap-1">
              {week.map((date, dayIndex) => {
                if (!date) {
                  return <div key={`blank-${dayIndex}`} role="gridcell" aria-hidden />;
                }
                const info = data?.dayMap.get(date);
                const available = info?.available ?? false;
                const isSelected =
                  selection.checkIn === date || selection.checkOut === date;
                const inRange =
                  selection.checkIn && selection.checkOut
                    ? date > selection.checkIn && date < selection.checkOut
                    : false;
                const isOverride = Boolean(
                  info && info.available && (info as { override?: boolean }).override,
                );
                const dayNumber = Number(date.slice(8, 10));
                const isToday = date === today;

                return (
                  <div key={date} role="gridcell" className="min-w-0">
                    <button
                      type="button"
                      data-date={date}
                      tabIndex={date === tabStopDate ? 0 : -1}
                      aria-label={dayAriaLabel(date, info)}
                      aria-disabled={!available}
                      aria-pressed={isSelected}
                      title={
                        info
                          ? info.available
                            ? `${formatINR(info.pricePaise)} per night${isOverride ? " Â· seasonal rate" : ""}`
                            : (REASON_LABEL[info.reason] ?? "Unavailable")
                          : undefined
                      }
                      onFocus={() => setFocusedDate(date)}
                      onClick={() => {
                        if (!available) return;
                        // A range that spans an unavailable night restarts selection here.
                        if (
                          selection.checkIn &&
                          !selection.checkOut &&
                          date > selection.checkIn
                        ) {
                          let blocked = false;
                          for (
                            let cursor = addDays(selection.checkIn, 1);
                            cursor < date;
                            cursor = addDays(cursor, 1)
                          ) {
                            if (!data?.dayMap.get(cursor)?.available) {
                              blocked = true;
                              break;
                            }
                          }
                          if (blocked) {
                            clearDates();
                            selectDate(date);
                            return;
                          }
                        }
                        selectDate(date);
                      }}
                      className={cn(
                        "relative flex aspect-square w-full items-center justify-center rounded-lg text-sm font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1",
                        isSelected &&
                          "bg-primary text-primary-foreground hover:bg-primary",
                        !isSelected && inRange && "bg-primary-soft text-foreground",
                        !isSelected &&
                          !inRange &&
                          available &&
                          "text-foreground hover:bg-muted",
                        !available &&
                          "cursor-not-allowed text-muted-foreground/50 line-through",
                        isToday && !isSelected && "ring-1 ring-primary/50",
                      )}
                    >
                      <span className="tabular-nums">{dayNumber}</span>
                      {isOverride && available && (
                        <span
                          className={cn(
                            "absolute bottom-1 size-1 rounded-full",
                            isSelected ? "bg-primary-foreground" : "bg-primary",
                          )}
                          aria-hidden
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-border bg-card" aria-hidden />
          Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded bg-primary" aria-hidden />
          Selected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded bg-primary-soft" aria-hidden />
          Your stay
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-3 rounded bg-muted text-muted-foreground line-through"
            aria-hidden
          />
          Booked / blocked
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-primary" aria-hidden />
          Seasonal rate
        </span>
      </div>
    </div>
  );
}
