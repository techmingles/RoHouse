import { formatDateIST, formatDateTimeIST } from "@/lib/utils";
import { absoluteUrl } from "@/lib/site";
import { formatGuestsLabel } from "@/lib/guests";
import {
  bookingCancelledEmail,
  bookingConfirmedEmail,
  bookingReceivedEmail,
} from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/transport";

export type BookingEmailInput = {
  reference: string;
  guestName: string;
  guestEmail: string;
  listingTitle: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  totalPaise: number;
};

function base(input: BookingEmailInput) {
  return {
    reference: input.reference,
    guestName: input.guestName,
    listingTitle: input.listingTitle,
    checkIn: formatDateIST(input.checkIn, "long"),
    checkOut: formatDateIST(input.checkOut, "long"),
    nights: input.nights,
    guestsLabel: formatGuestsLabel({
      adults: input.adults,
      children: input.children,
      infants: input.infants,
    }),
    totalPaise: input.totalPaise,
  };
}

export async function sendBookingReceivedEmail(
  input: BookingEmailInput & { expiresAt: Date },
): Promise<void> {
  const content = bookingReceivedEmail({
    ...base(input),
    expiresAtLabel: formatDateTimeIST(input.expiresAt),
    bookingUrl: absoluteUrl(`/booking/${input.reference}`),
  });
  await sendEmail({
    to: input.guestEmail,
    template: "booking-received",
    reference: input.reference,
    ...content,
  });
}

export async function sendBookingConfirmedEmail(
  input: BookingEmailInput & {
    area: string;
    address: string | null;
    checkInTime: string;
    checkOutTime: string;
    policyLabel: string;
    policySummary: string;
  },
): Promise<void> {
  const content = bookingConfirmedEmail({
    ...base(input),
    area: input.area,
    address: input.address,
    checkInTime: input.checkInTime,
    checkOutTime: input.checkOutTime,
    policyLabel: input.policyLabel,
    policySummary: input.policySummary,
    bookingUrl: absoluteUrl(`/booking/${input.reference}`),
  });
  await sendEmail({
    to: input.guestEmail,
    template: "booking-confirmed",
    reference: input.reference,
    ...content,
  });
}

export async function sendBookingCancelledEmail(
  input: BookingEmailInput & {
    refundEligible: boolean;
    refundPct: number;
    reason: string;
  },
): Promise<void> {
  const content = bookingCancelledEmail({
    ...base(input),
    refundEligible: input.refundEligible,
    refundPct: input.refundPct,
    reason: input.reason,
    bookingUrl: absoluteUrl(`/booking/${input.reference}`),
  });
  await sendEmail({
    to: input.guestEmail,
    template: "booking-cancelled",
    reference: input.reference,
    ...content,
  });
}
