import { describe, expect, it } from "vitest";
import {
  changedWorkspaceFields,
  GSTIN_PATTERN,
  hasWorkspaceSettings,
  normalizeGstin,
  phoneToLocal,
  SERVICE_FEE_PCT_MAX,
  settingsUpdateSchema,
  SETTINGS_DEFAULTS,
} from "@/lib/validation/admin-settings";

describe("settings helpers", () => {
  it("normalizes GSTIN to uppercase or null", () => {
    expect(normalizeGstin("  27aapfu0939f1zv ")).toBe("27AAPFU0939F1ZV");
    expect(normalizeGstin("")).toBeNull();
    expect(normalizeGstin(null)).toBeNull();
    expect(GSTIN_PATTERN.test("27AAPFU0939F1ZV")).toBe(true);
    expect(GSTIN_PATTERN.test("27AAPFU0939F1Z")).toBe(false);
    expect(GSTIN_PATTERN.test("27aapfu0939f1zv")).toBe(false);
    expect(GSTIN_PATTERN.test("27AAPFU0939F0ZV")).toBe(false);
  });

  it("converts E.164 Indian numbers to local 10-digit form", () => {
    expect(phoneToLocal("+919876543210")).toBe("9876543210");
    expect(phoneToLocal("919876543210")).toBe("9876543210");
    expect(phoneToLocal("09876543210")).toBe("9876543210");
    expect(phoneToLocal(null)).toBe("");
  });

  it("exposes defaults aligned with constants", () => {
    expect(SETTINGS_DEFAULTS).toMatchObject({
      serviceFeePct: 12,
      taxPct: 0,
      defaultCancellationPolicy: "MODERATE",
      currency: "INR",
      timezone: "Asia/Kolkata",
      gstin: null,
      notificationEmail: null,
    });
  });
});

describe("settingsUpdateSchema", () => {
  it("accepts, trims and normalizes workspace fields", () => {
    const parsed = settingsUpdateSchema.parse({
      serviceFeePct: 15,
      taxPct: 12,
      gstin: " 27aapfu0939f1zv ",
      defaultCancellationPolicy: "STRICT",
      notificationEmail: "  Bookings@RoHouse.in ",
    });
    expect(parsed).toEqual({
      serviceFeePct: 15,
      taxPct: 12,
      gstin: "27AAPFU0939F1ZV",
      defaultCancellationPolicy: "STRICT",
      notificationEmail: "bookings@rohouse.in",
    });
  });

  it("turns blank gstin and email into null", () => {
    const parsed = settingsUpdateSchema.parse({
      gstin: "   ",
      notificationEmail: "",
    });
    expect(parsed.gstin).toBeNull();
    expect(parsed.notificationEmail).toBeNull();
  });

  it("normalizes profile name and Indian phone", () => {
    const parsed = settingsUpdateSchema.parse({
      profile: { name: "  Asha Rao ", phone: "9876543210" },
    });
    expect(parsed.profile).toEqual({ name: "Asha Rao", phone: "+919876543210" });
  });

  it("rejects out-of-range percentages, fractional fees and bad formats", () => {
    expect(settingsUpdateSchema.safeParse({ serviceFeePct: -1 }).success).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ serviceFeePct: SERVICE_FEE_PCT_MAX + 1 })
        .success,
    ).toBe(false);
    expect(settingsUpdateSchema.safeParse({ serviceFeePct: 12.5 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ taxPct: 101 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ taxPct: "12" }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ gstin: "BADGSTIN" }).success).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ notificationEmail: "not-an-email" }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ defaultCancellationPolicy: "EXTREME" }).success,
    ).toBe(false);
    const badProfile = settingsUpdateSchema.safeParse({
      profile: { name: "A", phone: "12345" },
    });
    expect(badProfile.success).toBe(false);
    if (!badProfile.success) {
      const paths = badProfile.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toContain("profile.name");
      expect(paths).toContain("profile.phone");
    }
  });

  it("rejects an empty patch", () => {
    const result = settingsUpdateSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "No settings were provided to update.",
      );
    }
  });

  it("separates profile-only patches from workspace patches", () => {
    const profileOnly = settingsUpdateSchema.parse({
      profile: { name: "Asha Rao", phone: "9876543210" },
    });
    expect(hasWorkspaceSettings(profileOnly)).toBe(false);
    expect(changedWorkspaceFields(profileOnly)).toEqual([]);

    const workspace = settingsUpdateSchema.parse({
      profile: { name: "Asha Rao", phone: "9876543210" },
      taxPct: 5,
      gstin: "",
    });
    expect(hasWorkspaceSettings(workspace)).toBe(true);
    expect(changedWorkspaceFields(workspace)).toEqual(["taxPct", "gstin"]);
  });
});
