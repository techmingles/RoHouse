import { z } from "zod";
import { CANCELLATION_POLICY_KEYS } from "@/lib/validation/admin";
import {
  DEFAULT_CHECK_OUT_TIME,
  DEFAULT_CHECK_IN_TIME,
  DEFAULT_SERVICE_FEE_PCT,
  DEFAULT_TAX_PCT,
  TIMEZONE,
} from "@/lib/constants";
import { normalizeIndianPhone } from "@/lib/utils";

/**
 * Validation for the admin Settings screen and `PATCH /api/admin/settings`.
 * Client-safe (no Prisma / Node imports) so the settings form can reuse the
 * same GSTIN pattern and limits as the API.
 */

export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const SERVICE_FEE_PCT_MIN = 0;
export const SERVICE_FEE_PCT_MAX = 50;
export const TAX_PCT_MIN = 0;
export const TAX_PCT_MAX = 100;

export const SETTINGS_DEFAULTS = {
  serviceFeePct: DEFAULT_SERVICE_FEE_PCT,
  taxPct: DEFAULT_TAX_PCT,
  gstin: null as string | null,
  defaultCancellationPolicy: "MODERATE" as (typeof CANCELLATION_POLICY_KEYS)[number],
  notificationEmail: null as string | null,
  timezone: TIMEZONE,
  currency: "INR" as const,
  checkInTime: DEFAULT_CHECK_IN_TIME,
  checkOutTime: DEFAULT_CHECK_OUT_TIME,
} as const;

/** Uppercase + trim a GSTIN input; blank becomes null. */
export function normalizeGstin(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim().toUpperCase();
  return trimmed === "" ? null : trimmed;
}

/** Show an E.164 Indian mobile as its 10-digit local part for form inputs. */
export function phoneToLocal(e164: string | null | undefined): string {
  if (!e164) return "";
  const digits = e164.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits.slice(-10);
}

const gstinInput = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => value === "" || GSTIN_PATTERN.test(value),
    "Enter a valid 15-character GSTIN, e.g. 27AAPFU0939F1ZV.",
  )
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

const emailInput = z
  .string()
  .trim()
  .max(254, "Email must be 254 characters or fewer.")
  .transform((value) => value.toLowerCase())
  .refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Enter a valid email address.",
  )
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

export const settingsProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(100, "Name must be 100 characters or fewer."),
  phone: z
    .string()
    .trim()
    .min(1, "Enter a mobile number.")
    .transform((value, ctx) => {
      const normalized = normalizeIndianPhone(value);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid 10-digit Indian mobile number.",
        });
        return z.NEVER;
      }
      return normalized;
    }),
});

export const settingsUpdateSchema = z
  .object({
    profile: settingsProfileSchema.optional(),
    serviceFeePct: z
      .number()
      .int("Use a whole number.")
      .min(SERVICE_FEE_PCT_MIN, "Service fee must be between 0 and 50%.")
      .max(SERVICE_FEE_PCT_MAX, "Service fee must be between 0 and 50%.")
      .optional(),
    taxPct: z
      .number()
      .int("Use a whole number.")
      .min(TAX_PCT_MIN, "GST must be between 0 and 100%.")
      .max(TAX_PCT_MAX, "GST must be between 0 and 100%.")
      .optional(),
    gstin: gstinInput,
    defaultCancellationPolicy: z.enum(CANCELLATION_POLICY_KEYS).optional(),
    notificationEmail: emailInput,
  })
  .superRefine((value, ctx) => {
    const hasAny = Object.values(value).some((entry) => entry !== undefined);
    if (!hasAny) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: "No settings were provided to update.",
      });
    }
  });

export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;

export const WORKSPACE_FIELD_KEYS = [
  "serviceFeePct",
  "taxPct",
  "gstin",
  "defaultCancellationPolicy",
  "notificationEmail",
] as const;
export type WorkspaceFieldKey = (typeof WORKSPACE_FIELD_KEYS)[number];

/** True when the patch touches workspace-level (ADMIN only) settings. */
export function hasWorkspaceSettings(input: SettingsUpdateInput): boolean {
  return WORKSPACE_FIELD_KEYS.some((key) => input[key] !== undefined);
}

/** Workspace fields actually present in a patch (for audit metadata). */
export function changedWorkspaceFields(
  input: SettingsUpdateInput,
): WorkspaceFieldKey[] {
  return WORKSPACE_FIELD_KEYS.filter((key) => input[key] !== undefined);
}
