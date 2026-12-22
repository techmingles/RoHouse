import { CANCELLATION_POLICIES, type CancellationPolicyKey } from "@/lib/constants";

/**
 * Guest self-cancellation rules (dev/01-product-spec.md §5 + constants).
 *
 * - FLEXIBLE: cancel any time before check-in; full refund >= 24h before.
 * - MODERATE: cancel any time before check-in; full refund >= 5 days (120h),
 *   50% refund >= 48h, no refund inside 48h.
 * - STRICT: self-cancel only up to 14 days (336h) before check-in (50% refund);
 *   after that the booking can't be self-cancelled (409 CANCELLATION_NOT_ALLOWED).
 *
 * "Before check-in" is measured against the listing's check-in wall-clock time
 * in IST. Refunds are recorded as intent only in v1.
 */

export type CancellationDecision = {
  allowed: boolean;
  refundEligible: boolean;
  /** Share of the total that is eligible for a refund (0, 50 or 100). */
  refundPct: number;
  /** Hours until check-in (negative once check-in has passed). */
  hoursBefore: number;
  message: string;
};

const IST_OFFSET_MS = 330 * 60_000;
const HOUR_MS = 3_600_000;

export function checkInInstantIST(
  checkIn: string,
  checkInTime = "13:00",
): number | null {
  const dateParts = checkIn.split("-").map(Number);
  const [year, month, day] = dateParts;
  if (!year || !month || !day) return null;
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(checkInTime);
  const hour = timeMatch ? Number(timeMatch[1]) : 13;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return Date.UTC(year, month - 1, day, hour, minute) - IST_OFFSET_MS;
}

export function evaluateCancellation({
  policy,
  checkIn,
  checkInTime = "13:00",
  now = new Date(),
}: {
  policy: CancellationPolicyKey;
  checkIn: string;
  checkInTime?: string;
  now?: Date;
}): CancellationDecision {
  const checkInMs = checkInInstantIST(checkIn, checkInTime);
  if (checkInMs === null) {
    return {
      allowed: false,
      refundEligible: false,
      refundPct: 0,
      hoursBefore: 0,
      message: "We couldn't check this booking's cancellation window.",
    };
  }
  const hoursBefore = (checkInMs - now.getTime()) / HOUR_MS;

  if (hoursBefore <= 0) {
    return {
      allowed: false,
      refundEligible: false,
      refundPct: 0,
      hoursBefore,
      message: "This stay has already started and can no longer be cancelled online.",
    };
  }

  if (policy === "FLEXIBLE") {
    const refundPct = hoursBefore >= 24 ? 100 : 0;
    return {
      allowed: true,
      refundEligible: refundPct > 0,
      refundPct,
      hoursBefore,
      message:
        refundPct === 100
          ? "Free cancellation — you're eligible for a full refund."
          : "You can cancel, but the free-cancellation window (24 hours before check-in) has passed.",
    };
  }

  if (policy === "MODERATE") {
    const refundPct = hoursBefore >= 120 ? 100 : hoursBefore >= 48 ? 50 : 0;
    return {
      allowed: true,
      refundEligible: refundPct > 0,
      refundPct,
      hoursBefore,
      message:
        refundPct === 100
          ? "Free cancellation — you're eligible for a full refund."
          : refundPct === 50
            ? "You're eligible for a 50% refund under the moderate policy."
            : "You can cancel, but the refund window (48 hours before check-in) has passed.",
    };
  }

  // STRICT
  const allowed = hoursBefore >= 336;
  return {
    allowed,
    refundEligible: allowed,
    refundPct: allowed ? 50 : 0,
    hoursBefore,
    message: allowed
      ? "You're eligible for a 50% refund under the strict policy."
      : "The strict policy allows self-cancellation only up to 14 days before check-in. Please contact support.",
  };
}

/** Policy label + summary for emails/pages. */
export function policyDetails(policy: CancellationPolicyKey) {
  return {
    key: policy,
    label: CANCELLATION_POLICIES[policy].label,
    summary: CANCELLATION_POLICIES[policy].summary,
  };
}
