/** RoHouse application-wide constants (India-first defaults). */

export const APP_NAME = "RoHouse";
export const APP_TAGLINE = "Find your next stay.";

export const CURRENCY = "INR" as const;
export const LOCALE = "en-IN" as const;
export const TIMEZONE = "Asia/Kolkata" as const;
export const COUNTRY = "IN" as const;
export const PHONE_COUNTRY_CODE = "+91" as const;

/** Pricing defaults — configurable later from admin settings. */
export const DEFAULT_SERVICE_FEE_PCT = 12;
export const DEFAULT_TAX_PCT = 0;

/** Check-in / check-out wall-clock times (IST). */
export const DEFAULT_CHECK_IN_TIME = "13:00";
export const DEFAULT_CHECK_OUT_TIME = "11:00";

/** Launch cities with seed data. */
export const LAUNCH_CITIES = [
  { name: "Goa", region: "North Goa", blurb: "Beaches, cafés & Portuguese villas" },
  { name: "Mumbai", region: "Maharashtra", blurb: "Sea views & city energy" },
  { name: "Jaipur", region: "Rajasthan", blurb: "Havelis, forts & courtyards" },
  { name: "Manali", region: "Himachal Pradesh", blurb: "Pine valleys & mountain air" },
] as const;

/** Booking rules. */
export const PENDING_HOLD_MINUTES = 15;
export const MAX_BOOKING_NIGHTS = 365;
export const MAX_IMAGES_PER_LISTING = 12;
export const MAX_IMAGE_SIZE_MB = 10;

/** Customer-facing policy templates. */
export type CancellationPolicyKey = "FLEXIBLE" | "MODERATE" | "STRICT";

export const CANCELLATION_POLICIES: Record<
  CancellationPolicyKey,
  { label: string; summary: string }
> = {
  FLEXIBLE: {
    label: "Flexible",
    summary: "Full refund up to 24 hours before check-in.",
  },
  MODERATE: {
    label: "Moderate",
    summary:
      "Full refund up to 5 days before check-in; 50% refund up to 48 hours before.",
  },
  STRICT: {
    label: "Strict",
    summary: "50% refund up to 14 days before check-in; no refund after that.",
  },
};
