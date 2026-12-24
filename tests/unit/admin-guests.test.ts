import { describe, expect, it } from "vitest";
import {
  buildGuestDirectory,
  filterGuestDirectory,
  GUESTS_PER_PAGE,
  paginateGuestDirectory,
  type GuestBookingRow,
  type GuestUserRow,
} from "@/lib/admin/guests-calc";

const TODAY = "2026-12-24";

function booking(overrides: Partial<GuestBookingRow>): GuestBookingRow {
  return {
    guestEmail: "priya@example.com",
    guestName: "Priya Sharma",
    guestPhone: "+919876543210",
    guestId: null,
    checkIn: "2026-12-10",
    checkOut: "2026-12-12",
    status: "CONFIRMED",
    paymentStatus: "PAID",
    totalPaise: 100000,
    createdAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("buildGuestDirectory", () => {
  it("aggregates bookings per lowercased email", () => {
    const bookings: GuestBookingRow[] = [
      booking({
        guestEmail: "Priya@Example.com",
        guestName: "Old Name",
        guestPhone: "+919000000001",
        createdAt: "2026-11-01T10:00:00.000Z",
        checkIn: "2026-11-10",
        checkOut: "2026-11-12",
        status: "COMPLETED",
        totalPaise: 150000,
      }),
      booking({
        guestEmail: "priya@example.com",
        guestName: "Priya Sharma",
        guestPhone: "+919876543210",
        createdAt: "2026-12-01T10:00:00.000Z",
        checkIn: "2026-12-26",
        checkOut: "2026-12-28",
        status: "CONFIRMED",
        totalPaise: 110000,
      }),
      booking({
        guestEmail: "priya@example.com",
        createdAt: "2026-12-20T10:00:00.000Z",
        checkIn: "2027-01-05",
        checkOut: "2027-01-08",
        status: "PENDING",
        paymentStatus: "UNPAID",
        totalPaise: 200000,
      }),
      booking({
        guestEmail: "priya@example.com",
        createdAt: "2026-12-05T10:00:00.000Z",
        checkIn: "2027-02-01",
        checkOut: "2027-02-04",
        status: "CANCELLED",
        paymentStatus: "REFUNDED",
        totalPaise: 50000,
      }),
    ];
    const [entry] = buildGuestDirectory({ bookings, users: [], today: TODAY });
    expect(entry).toMatchObject({
      email: "priya@example.com",
      name: "Priya Sharma",
      phone: "+919876543210",
      bookingsCount: 4,
      upcomingCount: 2,
      completedCount: 1,
      cancelledCount: 1,
      totalSpentPaise: 260000,
      lastStayDate: "2027-01-08",
      firstBookingAt: "2026-11-01T10:00:00.000Z",
      lastBookingAt: "2026-12-20T10:00:00.000Z",
    });
    expect(entry?.isRegistered).toBe(false);
    expect(entry?.role).toBeNull();
  });

  it("excludes past stays from upcoming and cancelled stays from last stay", () => {
    const [entry] = buildGuestDirectory({
      bookings: [
        booking({
          status: "CONFIRMED",
          checkIn: "2026-11-01",
          checkOut: "2026-11-03",
        }),
        booking({
          status: "CANCELLED",
          checkIn: "2027-03-01",
          checkOut: "2027-03-05",
          createdAt: "2026-12-20T10:00:00.000Z",
        }),
      ],
      users: [],
      today: TODAY,
    });
    expect(entry?.upcomingCount).toBe(0);
    expect(entry?.lastStayDate).toBe("2026-11-03");
    expect(entry?.totalSpentPaise).toBe(100000);
  });

  it("joins registered users by email and falls back to their name/phone", () => {
    const users: GuestUserRow[] = [
      {
        id: "user-1",
        email: "Guest@Example.com",
        name: "Rohan Guest",
        phone: "+919111111111",
        role: "GUEST",
      },
      {
        id: "user-2",
        email: "owner@example.com",
        name: "Owner",
        phone: null,
        role: "ADMIN",
      },
    ];
    const entries = buildGuestDirectory({
      bookings: [
        booking({
          guestEmail: "guest@example.com",
          guestName: "",
          guestPhone: null,
          guestId: "user-1",
          createdAt: "2026-12-01T10:00:00.000Z",
        }),
        booking({
          guestEmail: "owner@example.com",
          guestName: "Owner",
          guestPhone: null,
          createdAt: "2026-12-02T10:00:00.000Z",
        }),
      ],
      users,
      today: TODAY,
    });
    expect(entries.map((entry) => entry.email)).toEqual([
      "owner@example.com",
      "guest@example.com",
    ]);
    const guest = entries.find((entry) => entry.email === "guest@example.com");
    expect(guest).toMatchObject({
      name: "Rohan Guest",
      phone: "+919111111111",
      userId: "user-1",
      role: "GUEST",
      isRegistered: true,
    });
    const owner = entries.find((entry) => entry.email === "owner@example.com");
    expect(owner).toMatchObject({
      name: "Owner",
      userId: "user-2",
      role: "ADMIN",
      isRegistered: true,
    });
  });

  it("skips blank emails and sorts by most recent booking", () => {
    const entries = buildGuestDirectory({
      bookings: [
        booking({
          guestEmail: "   ",
          createdAt: "2026-12-23T10:00:00.000Z",
        }),
        booking({
          guestEmail: "a@example.com",
          createdAt: "2026-12-01T10:00:00.000Z",
        }),
        booking({
          guestEmail: "b@example.com",
          createdAt: "2026-12-10T10:00:00.000Z",
        }),
      ],
      users: [],
      today: TODAY,
    });
    expect(entries.map((entry) => entry.email)).toEqual([
      "b@example.com",
      "a@example.com",
    ]);
  });
});

describe("filterGuestDirectory", () => {
  const entries = buildGuestDirectory({
    bookings: [
      booking({
        guestEmail: "priya@example.com",
        guestName: "Priya Sharma",
        guestPhone: "+919876543210",
        createdAt: "2026-12-02T10:00:00.000Z",
      }),
      booking({
        guestEmail: "arjun@example.com",
        guestName: "Arjun Mehta",
        guestPhone: "+919811112222",
        createdAt: "2026-12-01T10:00:00.000Z",
      }),
    ],
    users: [],
    today: TODAY,
  });

  it("returns all entries for a blank query", () => {
    expect(filterGuestDirectory(entries, "   ")).toHaveLength(2);
  });

  it("matches name and email case-insensitively", () => {
    expect(filterGuestDirectory(entries, "PRIYA").map((e) => e.email)).toEqual([
      "priya@example.com",
    ]);
    expect(filterGuestDirectory(entries, "ARJUN@").map((e) => e.email)).toEqual([
      "arjun@example.com",
    ]);
  });

  it("matches phone digits regardless of formatting", () => {
    expect(filterGuestDirectory(entries, "98765 43210").map((e) => e.email)).toEqual([
      "priya@example.com",
    ]);
    expect(filterGuestDirectory(entries, "81111").map((e) => e.email)).toEqual([
      "arjun@example.com",
    ]);
    expect(filterGuestDirectory(entries, "00000")).toEqual([]);
  });
});

describe("paginateGuestDirectory", () => {
  const entries = Array.from({ length: 23 }, (_, index) =>
    buildGuestDirectory({
      bookings: [
        booking({
          guestEmail: `guest${String(index).padStart(2, "0")}@example.com`,
          createdAt: new Date(Date.UTC(2026, 11, 1, 10, index)).toISOString(),
        }),
      ],
      users: [],
      today: TODAY,
    }),
  ).flat();

  it("returns the requested page and metadata", () => {
    const page2 = paginateGuestDirectory(entries, 2);
    expect(GUESTS_PER_PAGE).toBe(10);
    expect(page2.meta).toEqual({ total: 23, page: 2, perPage: 10, totalPages: 3 });
    expect(page2.data).toHaveLength(10);
    const page3 = paginateGuestDirectory(entries, 3);
    expect(page3.data).toHaveLength(3);
  });

  it("clamps out-of-range pages", () => {
    expect(paginateGuestDirectory(entries, 99).meta.page).toBe(3);
    expect(paginateGuestDirectory(entries, 0).meta.page).toBe(1);
    expect(paginateGuestDirectory([], 5)).toEqual({
      data: [],
      meta: { total: 0, page: 1, perPage: 10, totalPages: 1 },
    });
  });
});
