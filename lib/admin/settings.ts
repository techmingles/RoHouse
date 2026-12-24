import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import type { CancellationPolicy } from "@/lib/generated/prisma/enums";
import {
  SETTINGS_DEFAULTS,
  changedWorkspaceFields,
  hasWorkspaceSettings,
  phoneToLocal,
  type SettingsUpdateInput,
  type WorkspaceFieldKey,
} from "@/lib/validation/admin-settings";

/**
 * Workspace settings service (Phase 6).
 *
 * A single `workspace_settings` row (id = "default") stores fees, GST %, GSTIN,
 * the default cancellation policy and the notification email. Missing rows fall
 * back to the same defaults that the Prisma schema / lib/constants.ts use.
 * Profile edits are allowed for ADMIN + MANAGER; workspace edits are ADMIN-only.
 */

export type WorkspaceSettingsValues = {
  serviceFeePct: number;
  taxPct: number;
  gstin: string | null;
  defaultCancellationPolicy: CancellationPolicy;
  notificationEmail: string | null;
  timezone: string;
  currency: string;
  updatedAt: string | null;
};

export type SettingsProfile = {
  name: string;
  email: string;
  phone: string | null;
  role: "ADMIN" | "MANAGER";
};

export type SettingsPageData = {
  profile: SettingsProfile;
  settings: WorkspaceSettingsValues;
  canEditWorkspace: boolean;
};

export type SettingsActor = { id: string; ip?: string | null };

function defaultValues(): WorkspaceSettingsValues {
  return {
    serviceFeePct: SETTINGS_DEFAULTS.serviceFeePct,
    taxPct: SETTINGS_DEFAULTS.taxPct,
    gstin: SETTINGS_DEFAULTS.gstin,
    defaultCancellationPolicy: SETTINGS_DEFAULTS.defaultCancellationPolicy,
    notificationEmail: SETTINGS_DEFAULTS.notificationEmail,
    timezone: SETTINGS_DEFAULTS.timezone,
    currency: SETTINGS_DEFAULTS.currency,
    updatedAt: null,
  };
}

/** Current workspace settings, falling back to defaults when never saved. */
export async function getWorkspaceSettings(): Promise<WorkspaceSettingsValues> {
  try {
    const row = await prisma.workspaceSettings.findUnique({
      where: { id: "default" },
      select: {
        serviceFeePct: true,
        taxPct: true,
        gstin: true,
        defaultCancellationPolicy: true,
        notificationEmail: true,
        timezone: true,
        currency: true,
        updatedAt: true,
      },
    });
    if (!row) return defaultValues();
    return {
      ...row,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error("[settings] falling back to default workspace settings", error);
    return defaultValues();
  }
}

/** Fee/tax percentages used by the pricing engine. */
export async function getWorkspaceFees(): Promise<{
  serviceFeePct: number;
  taxPct: number;
}> {
  const settings = await getWorkspaceSettings();
  return { serviceFeePct: settings.serviceFeePct, taxPct: settings.taxPct };
}

/** Settings page data for the signed-in admin / manager. */
export async function getSettingsPageData(
  actorId: string,
): Promise<SettingsPageData | null> {
  const [user, settings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { name: true, email: true, phone: true, role: true },
    }),
    getWorkspaceSettings(),
  ]);
  if (!user || (user.role !== "ADMIN" && user.role !== "MANAGER")) return null;
  return {
    profile: {
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
    settings,
    canEditWorkspace: user.role === "ADMIN",
  };
}

export type UpdateSettingsResult =
  | {
      ok: true;
      profile: SettingsProfile;
      settings: WorkspaceSettingsValues;
      workspaceChanged: boolean;
    }
  | { ok: false; kind: "NOT_FOUND" }
  | { ok: false; kind: "FORBIDDEN"; message: string };

/** PATCH /api/admin/settings - profile for all admins, workspace for ADMIN only. */
export async function updateAdminSettings(
  actor: SettingsActor,
  input: SettingsUpdateInput,
): Promise<UpdateSettingsResult> {
  const touchesWorkspace = hasWorkspaceSettings(input);
  const workspaceFields: WorkspaceFieldKey[] = touchesWorkspace
    ? changedWorkspaceFields(input)
    : [];

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: { id: true, name: true, email: true, phone: true, role: true },
    });
    if (!user) return { ok: false, kind: "NOT_FOUND" };
    if (user.role !== "ADMIN" && user.role !== "MANAGER") {
      return {
        ok: false,
        kind: "FORBIDDEN",
        message: "You don't have access to workspace settings.",
      };
    }
    if (touchesWorkspace && user.role !== "ADMIN") {
      return {
        ok: false,
        kind: "FORBIDDEN",
        message: "Only workspace administrators can change fees, taxes and policies.",
      };
    }

    let profile: SettingsProfile = {
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    };

    if (input.profile) {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { name: input.profile.name, phone: input.profile.phone },
        select: { name: true, email: true, phone: true, role: true },
      });
      profile = {
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        role: updated.role === "ADMIN" ? "ADMIN" : "MANAGER",
      };
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "settings.profile.updated",
          entity: "settings",
          entityId: actor.id,
          metadata: {
            name: input.profile.name,
            phone: input.profile.phone,
            phoneLocal: phoneToLocal(input.profile.phone),
          },
          ip: actor.ip ?? null,
        },
        tx,
      );
    }

    if (touchesWorkspace) {
      const data = {
        ...(input.serviceFeePct !== undefined
          ? { serviceFeePct: input.serviceFeePct }
          : {}),
        ...(input.taxPct !== undefined ? { taxPct: input.taxPct } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
        ...(input.defaultCancellationPolicy !== undefined
          ? { defaultCancellationPolicy: input.defaultCancellationPolicy }
          : {}),
        ...(input.notificationEmail !== undefined
          ? { notificationEmail: input.notificationEmail }
          : {}),
      };
      const row = await tx.workspaceSettings.upsert({
        where: { id: "default" },
        create: { id: "default", ...data, updatedBy: actor.id },
        update: { ...data, updatedBy: actor.id },
        select: {
          serviceFeePct: true,
          taxPct: true,
          gstin: true,
          defaultCancellationPolicy: true,
          notificationEmail: true,
          timezone: true,
          currency: true,
          updatedAt: true,
        },
      });
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "settings.updated",
          entity: "settings",
          entityId: null,
          metadata: { fields: workspaceFields, values: data },
          ip: actor.ip ?? null,
        },
        tx,
      );
      return {
        ok: true,
        profile,
        settings: { ...row, updatedAt: row.updatedAt.toISOString() },
        workspaceChanged: true,
      };
    }

    const settings = await getWorkspaceSettings();
    return { ok: true, profile, settings, workspaceChanged: false };
  });
}
