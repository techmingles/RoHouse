import type { BlockReason, PaymentStatus } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { buildCalendarDays } from "@/lib/admin/calendar-calc";
import { toIsoDate, todayInIST } from "@/lib/availability";
import { expireStaleHolds, isExclusionViolation } from "@/lib/booking-service";
import { buildListingCalendarIcs, type ListingCalendarEvent } from "@/lib/ics";
import { isUuid } from "@/lib/validation/admin";
import type {
  AdminCalendarQuery,
  BlockReasonValue,
  PlaceBlockInput,
} from "@/lib/validation/admin-bookings";

/**
 * Admin calendar + listing block service (Phase 6).
 *
 * The calendar is a listing-rows × IST-days grid of active bookings (pending
 * holds + confirmed stays) and blocked ranges. Blocks are half-open
 * [startDate, endDate) ranges, serialized per listing with booking creation and
 * blocked over any active booking.
 */

export type AdminCalendarActor = { id: string; ip?: string | null };

export type CalendarListingCover = { url: string; alt: string | null } | null;

export type CalendarBookingItem = {
  id: string;
  reference: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  status: "PENDING" | "CONFIRMED";
  paymentStatus: PaymentStatus;
  totalPaise: number;
};

export type CalendarBlockItem = {
  id: string;
  startDate: string;
  endDate: string;
  reason: BlockReason;
  note: string | null;
};

export type CalendarRow = {
  listing: {
    id: string;
    slug: string;
    title: string;
    city: string;
    neighborhood: string | null;
    status: string;
    cover: CalendarListingCover;
  };
  bookings: CalendarBookingItem[];
  blocks: CalendarBlockItem[];
};

export type AdminCalendarResult = {
  from: string;
  to: string;
  days: string[];
  today: string;
  listings: Array<{ id: string; title: string; city: string; slug: string }>;
  rows: CalendarRow[];
};

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export async function getAdminCalendar(
  query: AdminCalendarQuery,
  now: Date = new Date(),
): Promise<AdminCalendarResult> {
  await expireStaleHolds(now).catch(() => undefined);
  const { from, to, listingId } = query;
  const fromDate = utcDate(from);
  const toDate = utcDate(to);

  const [listingOptions, listingRows] = await Promise.all([
    prisma.listing.findMany({
      where: { status: { not: "ARCHIVED" } },
      select: { id: true, title: true, city: true, slug: true },
      orderBy: [{ title: "asc" }],
    }),
    prisma.listing.findMany({
      where: {
        status: { not: "ARCHIVED" },
        ...(listingId ? { id: listingId } : {}),
      },
      select: {
        id: true,
        slug: true,
        title: true,
        city: true,
        neighborhood: true,
        status: true,
        images: {
          select: { url: true, alt: true, isCover: true, position: true },
          orderBy: [{ isCover: "desc" }, { position: "asc" }],
          take: 1,
        },
        bookings: {
          where: {
            status: { in: ["PENDING", "CONFIRMED"] },
            checkIn: { lt: toDate },
            checkOut: { gt: fromDate },
          },
          orderBy: [{ checkIn: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            reference: true,
            guestName: true,
            checkIn: true,
            checkOut: true,
            nights: true,
            status: true,
            paymentStatus: true,
            totalPaise: true,
          },
        },
        blocks: {
          where: { startDate: { lt: toDate }, endDate: { gt: fromDate } },
          orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            startDate: true,
            endDate: true,
            reason: true,
            note: true,
          },
        },
      },
      orderBy: [{ title: "asc" }],
    }),
  ]);

  const rows: CalendarRow[] = listingRows.map((row) => {
    const cover = row.images[0];
    return {
      listing: {
        id: row.id,
        slug: row.slug,
        title: row.title,
        city: row.city,
        neighborhood: row.neighborhood,
        status: row.status,
        cover: cover ? { url: cover.url, alt: cover.alt } : null,
      },
      bookings: row.bookings
        .filter(
          (booking): booking is typeof booking & { status: "PENDING" | "CONFIRMED" } =>
            booking.status === "PENDING" || booking.status === "CONFIRMED",
        )
        .map((booking) => ({
          id: booking.id,
          reference: booking.reference,
          guestName: booking.guestName,
          checkIn: toIsoDate(booking.checkIn),
          checkOut: toIsoDate(booking.checkOut),
          nights: booking.nights,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
          totalPaise: booking.totalPaise,
        })),
      blocks: row.blocks.map((block) => ({
        id: block.id,
        startDate: toIsoDate(block.startDate),
        endDate: toIsoDate(block.endDate),
        reason: block.reason,
        note: block.note,
      })),
    };
  });

  return {
    from,
    to,
    days: buildCalendarDays(from, to),
    today: todayInIST(now),
    listings: listingOptions,
    rows,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Listing blocks: POST /api/admin/listings/:id/blocks, DELETE /api/admin/blocks/:id
// ─────────────────────────────────────────────────────────────────────────────

export type ListingBlockDto = {
  id: string;
  listingId: string;
  startDate: string;
  endDate: string;
  reason: BlockReason;
  note: string | null;
};

export type CreateListingBlockResult =
  | { kind: "CREATED"; block: ListingBlockDto }
  | { kind: "NOT_FOUND" }
  | {
      kind: "CONFLICT";
      message: string;
      details: Record<string, unknown>;
    };

export async function createListingBlock(
  listingId: string,
  input: PlaceBlockInput,
  actor: AdminCalendarActor,
  options: { now?: Date } = {},
): Promise<CreateListingBlockResult> {
  if (!isUuid(listingId)) return { kind: "NOT_FOUND" };
  const now = options.now ?? new Date();
  const startDate = utcDate(input.startDate);
  const endDate = utcDate(input.endDate);

  try {
    return await prisma.$transaction(
      async (tx): Promise<CreateListingBlockResult> => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM listings WHERE id = ${listingId}::uuid FOR UPDATE
        `;
        if (locked.length === 0) return { kind: "NOT_FOUND" };

        const listing = await tx.listing.findUnique({
          where: { id: listingId },
          select: { id: true, status: true },
        });
        if (!listing || listing.status === "ARCHIVED") {
          return { kind: "NOT_FOUND" };
        }

        // Release expired holds before checking for conflicting stays.
        await tx.booking.updateMany({
          where: {
            listingId,
            status: "PENDING",
            paymentStatus: { not: "PAID" },
            expiresAt: { lt: now },
          },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            cancellationReason: "Payment window expired",
          },
        });

        const booking = await tx.booking.findFirst({
          where: {
            listingId,
            status: { in: ["PENDING", "CONFIRMED"] },
            checkIn: { lt: endDate },
            checkOut: { gt: startDate },
          },
          orderBy: { checkIn: "asc" },
          select: {
            id: true,
            reference: true,
            guestName: true,
            checkIn: true,
            checkOut: true,
            status: true,
          },
        });
        if (booking) {
          return {
            kind: "CONFLICT",
            message: `Those dates overlap booking ${booking.reference}. Cancel or move that booking first.`,
            details: {
              booking: {
                id: booking.id,
                reference: booking.reference,
                guestName: booking.guestName,
                checkIn: toIsoDate(booking.checkIn),
                checkOut: toIsoDate(booking.checkOut),
                status: booking.status,
              },
            },
          };
        }

        const overlapping = await tx.listingBlock.findFirst({
          where: {
            listingId,
            startDate: { lt: endDate },
            endDate: { gt: startDate },
          },
          select: { id: true, startDate: true, endDate: true, reason: true },
        });
        if (overlapping) {
          return {
            kind: "CONFLICT",
            message: "Those dates overlap an existing block on this stay.",
            details: {
              block: {
                id: overlapping.id,
                startDate: toIsoDate(overlapping.startDate),
                endDate: toIsoDate(overlapping.endDate),
                reason: overlapping.reason,
              },
            },
          };
        }

        const block = await tx.listingBlock.create({
          data: {
            listingId,
            startDate,
            endDate,
            reason: input.reason,
            note: input.note,
            createdBy: actor.id,
            createdAt: now,
          },
          select: {
            id: true,
            listingId: true,
            startDate: true,
            endDate: true,
            reason: true,
            note: true,
          },
        });

        await writeAuditLog(
          {
            actorId: actor.id,
            action: "listing.block.created",
            entity: "listing",
            entityId: listingId,
            metadata: {
              blockId: block.id,
              startDate: input.startDate,
              endDate: input.endDate,
              reason: input.reason,
              note: input.note,
            },
            ip: actor.ip ?? null,
          },
          tx,
        );

        return {
          kind: "CREATED",
          block: {
            id: block.id,
            listingId: block.listingId,
            startDate: toIsoDate(block.startDate),
            endDate: toIsoDate(block.endDate),
            reason: block.reason,
            note: block.note,
          },
        };
      },
      { isolationLevel: "Serializable", timeout: 15_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (isExclusionViolation(error)) {
      return {
        kind: "CONFLICT",
        message: "Those dates overlap an existing block on this stay.",
        details: {},
      };
    }
    throw error;
  }
}

export type DeleteListingBlockResult =
  { kind: "DELETED"; blockId: string; listingId: string } | { kind: "NOT_FOUND" };

export async function deleteListingBlock(
  blockId: string,
  actor: AdminCalendarActor,
): Promise<DeleteListingBlockResult> {
  if (!isUuid(blockId)) return { kind: "NOT_FOUND" };
  return prisma.$transaction(async (tx): Promise<DeleteListingBlockResult> => {
    const block = await tx.listingBlock.findUnique({
      where: { id: blockId },
      select: {
        id: true,
        listingId: true,
        startDate: true,
        endDate: true,
        reason: true,
      },
    });
    if (!block) return { kind: "NOT_FOUND" };

    await tx.listingBlock.delete({ where: { id: blockId } });
    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.block.deleted",
        entity: "listing",
        entityId: block.listingId,
        metadata: {
          blockId: block.id,
          startDate: toIsoDate(block.startDate),
          endDate: toIsoDate(block.endDate),
          reason: block.reason,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );
    return { kind: "DELETED", blockId, listingId: block.listingId };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Listing .ics export: GET /api/admin/listings/:id/ical
// ─────────────────────────────────────────────────────────────────────────────

const BLOCK_REASON_LABELS: Record<BlockReasonValue, string> = {
  BLOCK: "Blocked",
  MAINTENANCE: "Maintenance",
  OWNER_STAY: "Owner stay",
};

export type ListingIcsResult = {
  ics: string;
  nickname: string;
};

export async function getListingIcs(
  listingId: string,
  now: Date = new Date(),
): Promise<ListingIcsResult | null> {
  if (!isUuid(listingId)) return null;
  await expireStaleHolds(now, { listingId }).catch(() => undefined);

  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: {
      id: true,
      title: true,
      slug: true,
      bookings: {
        where: {
          status: { in: ["PENDING", "CONFIRMED"] },
          checkOut: { gt: utcDate(todayInIST(now)) },
        },
        orderBy: [{ checkIn: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          reference: true,
          guestName: true,
          checkIn: true,
          checkOut: true,
          nights: true,
          status: true,
          adults: true,
          children: true,
        },
      },
      blocks: {
        where: { endDate: { gt: utcDate(todayInIST(now)) } },
        orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
        select: { id: true, startDate: true, endDate: true, reason: true, note: true },
      },
    },
  });
  if (!listing) return null;

  const events: ListingCalendarEvent[] = [];
  for (const booking of listing.bookings) {
    const pending = booking.status === "PENDING";
    const guests = booking.adults + booking.children;
    events.push({
      id: `booking-${booking.id}`,
      type: "BOOKING",
      startDate: toIsoDate(booking.checkIn),
      endDate: toIsoDate(booking.checkOut),
      summary: pending
        ? `Pending hold ${booking.reference} — ${booking.guestName}`
        : `Booked ${booking.reference} — ${booking.guestName}`,
      description: `${booking.nights} ${booking.nights === 1 ? "night" : "nights"} · ${guests} ${guests === 1 ? "guest" : "guests"} · ${pending ? "Pending payment" : "Confirmed"}`,
      reference: booking.reference,
      tentative: pending,
    });
  }
  for (const block of listing.blocks) {
    events.push({
      id: `block-${block.id}`,
      type: "BLOCK",
      startDate: toIsoDate(block.startDate),
      endDate: toIsoDate(block.endDate),
      summary: `Blocked — ${BLOCK_REASON_LABELS[block.reason]}${block.note ? ` · ${block.note}` : ""}`,
      description: "Dates made unavailable on RoHouse.",
    });
  }

  const ics = buildListingCalendarIcs({
    listingId: listing.id,
    listingTitle: listing.title,
    events,
    now,
  });
  return { ics, nickname: `rohouse-${listing.slug}` };
}
