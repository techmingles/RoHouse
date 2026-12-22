import { formatINR } from "@/lib/utils";

/** Simple, dependency-free transactional email templates (HTML + plain text). */

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
};

export type BookingEmailBase = {
  reference: string;
  guestName: string;
  listingTitle: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guestsLabel: string;
  totalPaise: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(params: {
  preheader: string;
  heading: string;
  intro: string;
  rows: Array<{ label: string; value: string }>;
  bodyHtml?: string;
  cta?: { label: string; href: string };
  footnote?: string;
}): string {
  const rows = params.rows
    .map(
      (row) => `
        <tr>
          <td style="padding:10px 0;color:#6b6560;font-size:14px;border-bottom:1px solid #e7e1d8;">${escapeHtml(row.label)}</td>
          <td style="padding:10px 0;color:#1c1917;font-size:14px;font-weight:600;text-align:right;border-bottom:1px solid #e7e1d8;">${escapeHtml(row.value)}</td>
        </tr>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en-IN">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${escapeHtml(params.heading)}</title></head>
  <body style="margin:0;padding:24px 12px;background:#faf7f2;font-family:Inter,Arial,Helvetica,sans-serif;color:#1c1917;">
    <span style="display:none;opacity:0;color:transparent;height:0;width:0;overflow:hidden;">${escapeHtml(params.preheader)}</span>
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e1d8;border-radius:16px;padding:28px 24px;">
      <p style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#c4553b;">RoHouse</p>
      <h1 style="margin:0 0 8px;font-size:22px;line-height:1.25;color:#1c1917;">${escapeHtml(params.heading)}</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#6b6560;">${escapeHtml(params.intro)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rows}</table>
      ${params.bodyHtml ?? ""}
      ${
        params.cta
          ? `<p style="margin:24px 0 8px;"><a href="${escapeHtml(params.cta.href)}" style="display:inline-block;background:#c4553b;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px;">${escapeHtml(params.cta.label)}</a></p>`
          : ""
      }
      ${params.footnote ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#6b6560;">${escapeHtml(params.footnote)}</p>` : ""}
      <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e7e1d8;font-size:12px;color:#6b6560;">RoHouse · Verified stays across India · Prices in ₹ (INR)</p>
    </div>
  </body>
</html>`;
}

function rowList(rows: Array<{ label: string; value: string }>): string {
  return rows.map((row) => `${row.label}: ${row.value}`).join("\n");
}

function stayRows(data: BookingEmailBase) {
  return [
    { label: "Booking reference", value: data.reference },
    { label: "Stay", value: data.listingTitle },
    { label: "Check-in", value: data.checkIn },
    { label: "Check-out", value: data.checkOut },
    { label: "Nights", value: String(data.nights) },
    { label: "Guests", value: data.guestsLabel },
    { label: "Total", value: `${formatINR(data.totalPaise)} (incl. fees)` },
  ];
}

export function bookingReceivedEmail(
  data: BookingEmailBase & { expiresAtLabel: string; bookingUrl: string },
): EmailContent {
  const rows = [
    ...stayRows(data),
    { label: "Payment window", value: `Until ${data.expiresAtLabel} IST` },
  ];
  return {
    subject: `Complete your booking ${data.reference} — dates held for 15 minutes`,
    html: layout({
      preheader: `Your dates are held until ${data.expiresAtLabel} IST.`,
      heading: "Your dates are on hold",
      intro: `Hi ${data.guestName}, we've held your dates at ${data.listingTitle}. Complete the payment within 15 minutes to confirm your stay.`,
      rows,
      cta: { label: "Complete payment", href: data.bookingUrl },
      footnote:
        "If payment isn't completed in time, the hold is released automatically and the dates become available to other guests.",
    }),
    text: [
      `Hi ${data.guestName},`,
      "",
      `We've held your dates at ${data.listingTitle}. Complete payment within 15 minutes to confirm your stay.`,
      "",
      rowList(rows),
      "",
      `Complete payment: ${data.bookingUrl}`,
      "",
      "If payment isn't completed in time, the hold is released automatically.",
    ].join("\n"),
  };
}

export function bookingConfirmedEmail(
  data: BookingEmailBase & {
    area: string;
    address: string | null;
    checkInTime: string;
    checkOutTime: string;
    policyLabel: string;
    policySummary: string;
    bookingUrl: string;
  },
): EmailContent {
  const rows = [
    ...stayRows(data),
    {
      label: "Check-in / check-out",
      value: `After ${data.checkInTime} IST / before ${data.checkOutTime} IST`,
    },
    { label: "Area", value: data.area },
    ...(data.address ? [{ label: "Address", value: data.address }] : []),
    {
      label: "Cancellation policy",
      value: `${data.policyLabel} — ${data.policySummary}`,
    },
  ];
  return {
    subject: `Booking confirmed ${data.reference} — ${data.listingTitle}`,
    html: layout({
      preheader: `Your stay at ${data.listingTitle} is confirmed.`,
      heading: "Your stay is confirmed",
      intro: `Hi ${data.guestName}, your payment was successful and your stay at ${data.listingTitle} is booked. We've shared the details below.`,
      rows,
      cta: { label: "View booking", href: data.bookingUrl },
      footnote:
        "Check-in and check-out times are in Indian Standard Time (IST). Add the stay to your calendar from the booking page.",
    }),
    text: [
      `Hi ${data.guestName},`,
      "",
      `Your payment was successful and your stay at ${data.listingTitle} is confirmed.`,
      "",
      rowList(rows),
      "",
      `View booking: ${data.bookingUrl}`,
      "",
      "Check-in and check-out times are in Indian Standard Time (IST).",
    ].join("\n"),
  };
}

export function bookingCancelledEmail(
  data: BookingEmailBase & {
    refundEligible: boolean;
    refundPct: number;
    reason: string;
    bookingUrl: string;
  },
): EmailContent {
  const refundLine = data.refundEligible
    ? `Eligible for a ${data.refundPct}% refund (${formatINR(
        Math.round((data.totalPaise * data.refundPct) / 100),
      )}). Refunds are processed manually and may take 5–7 working days.`
    : "No refund is due under the cancellation policy for this booking.";
  const rows = [
    ...stayRows(data),
    { label: "Reason", value: data.reason },
    { label: "Refund", value: refundLine },
  ];
  return {
    subject: `Booking cancelled ${data.reference} — ${data.listingTitle}`,
    html: layout({
      preheader: `Your booking ${data.reference} has been cancelled.`,
      heading: "Your booking is cancelled",
      intro: `Hi ${data.guestName}, your booking at ${data.listingTitle} has been cancelled and the dates have been released.`,
      rows,
      cta: { label: "View booking", href: data.bookingUrl },
      footnote: "If you didn't request this cancellation, please contact support.",
    }),
    text: [
      `Hi ${data.guestName},`,
      "",
      `Your booking at ${data.listingTitle} has been cancelled and the dates have been released.`,
      "",
      rowList(rows),
      "",
      `View booking: ${data.bookingUrl}`,
    ].join("\n"),
  };
}
