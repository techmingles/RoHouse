"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { formatDateRangeIST, formatINR } from "@/lib/utils";
import { useBooking } from "@/components/booking/booking-context";
import { Button } from "@/components/ui/button";

/** Sticky mobile bar on the listing detail page: price + primary CTA. */
export function MobileReserveBar({
  listingId,
  basePricePaise,
}: {
  listingId: string;
  basePricePaise: number;
}) {
  const { selection, adults } = useBooking();
  const { checkIn, checkOut } = selection;
  const hasRange = Boolean(checkIn && checkOut);

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
        <div className="min-w-0">
          {hasRange && checkIn && checkOut ? (
            <>
              <p className="truncate text-sm font-semibold text-foreground">
                {formatDateRangeIST(checkIn, checkOut)}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {adults} {adults === 1 ? "guest" : "guests"} · smart pricing applied in
                checkout
              </p>
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-foreground">
                <span className="tabular-nums">{formatINR(basePricePaise)}</span>{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  / night
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                Pick dates to see your total
              </p>
            </>
          )}
        </div>
        {hasRange && checkIn && checkOut ? (
          <Button asChild className="h-11 shrink-0 px-5 text-base">
            <Link
              href={`/book/${listingId}?checkIn=${checkIn}&checkOut=${checkOut}&adults=${adults}`}
            >
              Reserve
            </Link>
          </Button>
        ) : (
          <Button asChild className="h-11 shrink-0 gap-2 px-5 text-base">
            <a href="#availability">
              <CalendarDays className="size-4" aria-hidden />
              Choose dates
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
