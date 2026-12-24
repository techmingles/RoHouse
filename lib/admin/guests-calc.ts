/**
 * Pure guest-directory aggregation for `/api/admin/guests` and the Guests page.
 * Groups bookings by lowercased guest email, joins registered users by email
 * and computes stay/spend counts. Client-safe (no Prisma / Node imports).
 */

export const GUESTS_PER_PAGE = 10;

export type GuestBookingRow = {
  guestEmail: string;
  guestName: string;
  guestPhone: string | null;
  guestId: string | null;
  checkIn: string;
  checkOut: string;
  status: string;
  paymentStatus: string;
  totalPaise: number;
  createdAt: string;
};

export type GuestUserRow = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: string;
};

export type GuestDirectoryEntry = {
  email: string;
  name: string;
  phone: string | null;
  userId: string | null;
  role: string | null;
  isRegistered: boolean;
  bookingsCount: number;
  upcomingCount: number;
  completedCount: number;
  cancelledCount: number;
  totalSpentPaise: number;
  lastStayDate: string | null;
  firstBookingAt: string;
  lastBookingAt: string;
};

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function compareIsoDesc(a: string, b: string): number {
  return Date.parse(b) - Date.parse(a);
}

/**
 * Aggregate bookings into one entry per guest email. Name/phone come from the
 * most recent booking, falling back to the registered user's profile.
 */
export function buildGuestDirectory(input: {
  bookings: readonly GuestBookingRow[];
  users: readonly GuestUserRow[];
  today: string;
}): GuestDirectoryEntry[] {
  const usersByEmail = new Map<string, GuestUserRow>();
  for (const user of input.users) {
    usersByEmail.set(normaliseEmail(user.email), user);
  }

  type Accumulator = {
    email: string;
    latestName: string;
    latestPhone: string | null;
    userId: string | null;
    bookingsCount: number;
    upcomingCount: number;
    completedCount: number;
    cancelledCount: number;
    totalSpentPaise: number;
    lastStayDate: string | null;
    firstBookingAt: string;
    lastBookingAt: string;
    latestAt: number;
  };

  const groups = new Map<string, Accumulator>();
  for (const booking of input.bookings) {
    const email = normaliseEmail(booking.guestEmail);
    if (!email) continue;
    const createdAtMs = Date.parse(booking.createdAt);
    let acc = groups.get(email);
    if (!acc) {
      acc = {
        email,
        latestName: booking.guestName,
        latestPhone: booking.guestPhone,
        userId: booking.guestId,
        bookingsCount: 0,
        upcomingCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        totalSpentPaise: 0,
        lastStayDate: null,
        firstBookingAt: booking.createdAt,
        lastBookingAt: booking.createdAt,
        latestAt: createdAtMs,
      };
      groups.set(email, acc);
    }

    acc.bookingsCount += 1;
    if (createdAtMs > acc.latestAt) {
      acc.latestAt = createdAtMs;
      acc.latestName = booking.guestName;
      acc.latestPhone = booking.guestPhone;
      acc.lastBookingAt = booking.createdAt;
    }
    if (createdAtMs < Date.parse(acc.firstBookingAt)) {
      acc.firstBookingAt = booking.createdAt;
    }
    if (!acc.userId && booking.guestId) acc.userId = booking.guestId;

    if (booking.status === "COMPLETED") acc.completedCount += 1;
    if (booking.status === "CANCELLED") acc.cancelledCount += 1;
    if (
      (booking.status === "CONFIRMED" || booking.status === "PENDING") &&
      booking.checkOut >= input.today
    ) {
      acc.upcomingCount += 1;
    }
    if (
      (booking.status === "CONFIRMED" || booking.status === "COMPLETED") &&
      booking.paymentStatus === "PAID"
    ) {
      acc.totalSpentPaise += booking.totalPaise;
    }
    if (booking.status !== "CANCELLED") {
      if (acc.lastStayDate === null || booking.checkOut > acc.lastStayDate) {
        acc.lastStayDate = booking.checkOut;
      }
    }
  }

  const entries: GuestDirectoryEntry[] = [];
  for (const acc of groups.values()) {
    const user = usersByEmail.get(acc.email);
    entries.push({
      email: acc.email,
      name: acc.latestName || user?.name || acc.email,
      phone: acc.latestPhone ?? user?.phone ?? null,
      userId: acc.userId ?? user?.id ?? null,
      role: user?.role ?? null,
      isRegistered: Boolean(user),
      bookingsCount: acc.bookingsCount,
      upcomingCount: acc.upcomingCount,
      completedCount: acc.completedCount,
      cancelledCount: acc.cancelledCount,
      totalSpentPaise: acc.totalSpentPaise,
      lastStayDate: acc.lastStayDate,
      firstBookingAt: acc.firstBookingAt,
      lastBookingAt: acc.lastBookingAt,
    });
  }

  return entries.sort(
    (a, b) =>
      compareIsoDesc(a.lastBookingAt, b.lastBookingAt) ||
      a.email.localeCompare(b.email),
  );
}

/** Case-insensitive search across name, email and phone digits. */
export function filterGuestDirectory(
  entries: readonly GuestDirectoryEntry[],
  q: string,
): GuestDirectoryEntry[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [...entries];
  const digits = needle.replace(/\D/g, "");
  return entries.filter((entry) => {
    if (
      entry.name.toLowerCase().includes(needle) ||
      entry.email.includes(needle) ||
      (entry.phone ?? "").toLowerCase().includes(needle)
    ) {
      return true;
    }
    if (digits.length > 0) {
      const phoneDigits = (entry.phone ?? "").replace(/\D/g, "");
      if (phoneDigits.includes(digits)) return true;
    }
    return false;
  });
}

export function paginateGuestDirectory(
  entries: readonly GuestDirectoryEntry[],
  page: number,
  perPage: number = GUESTS_PER_PAGE,
): {
  data: GuestDirectoryEntry[];
  meta: { total: number; page: number; perPage: number; totalPages: number };
} {
  const total = entries.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * perPage;
  return {
    data: entries.slice(start, start + perPage),
    meta: { total, page: safePage, perPage, totalPages },
  };
}
