import { prisma } from "@/lib/db";
import { toIsoDate, todayInIST } from "@/lib/availability";
import { expireStaleHolds } from "@/lib/booking-service";
import {
  buildGuestDirectory,
  filterGuestDirectory,
  paginateGuestDirectory,
  type GuestBookingRow,
  type GuestDirectoryEntry,
  type GuestUserRow,
} from "@/lib/admin/guests-calc";
import type { AdminGuestQuery } from "@/lib/validation/admin-bookings";

/** Admin guests service (Phase 6): bookings aggregated per guest email. */

export type AdminGuestsResult = {
  data: GuestDirectoryEntry[];
  meta: { total: number; page: number; perPage: number; totalPages: number };
};

export async function listAdminGuests(
  query: AdminGuestQuery,
  now: Date = new Date(),
): Promise<AdminGuestsResult> {
  await expireStaleHolds(now).catch(() => undefined);

  const [bookings, users] = await Promise.all([
    prisma.booking.findMany({
      select: {
        guestEmail: true,
        guestName: true,
        guestPhone: true,
        guestId: true,
        checkIn: true,
        checkOut: true,
        status: true,
        paymentStatus: true,
        totalPaise: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.findMany({
      select: { id: true, email: true, name: true, phone: true, role: true },
    }),
  ]);

  const bookingRows: GuestBookingRow[] = bookings.map((booking) => ({
    guestEmail: booking.guestEmail,
    guestName: booking.guestName,
    guestPhone: booking.guestPhone,
    guestId: booking.guestId,
    checkIn: toIsoDate(booking.checkIn),
    checkOut: toIsoDate(booking.checkOut),
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    totalPaise: booking.totalPaise,
    createdAt: booking.createdAt.toISOString(),
  }));

  const userRows: GuestUserRow[] = users.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
  }));

  const directory = buildGuestDirectory({
    bookings: bookingRows,
    users: userRows,
    today: todayInIST(now),
  });
  const filtered = filterGuestDirectory(directory, query.q);
  return paginateGuestDirectory(filtered, query.page);
}
