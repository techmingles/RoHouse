import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { SettingsForm } from "@/components/admin/settings-form";
import { getSettingsPageData } from "@/lib/admin/settings";
import { currentAdmin } from "@/lib/auth-guard";

export const metadata: Metadata = {
  title: "Settings",
  description: "RoHouse admin workspace settings.",
  robots: { index: false, follow: false },
};

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}

function SettingsSkeleton() {
  return (
    <div className="max-w-3xl space-y-4">
      <div className="mb-6 space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="h-9 w-40 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted" />
      </div>
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="h-56 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}

async function SettingsContent() {
  // Reads cookies (auth session) - must run inside Suspense.
  await io();
  const user = await currentAdmin();
  if (!user) redirect("/admin/login?next=%2Fadmin%2Fsettings");
  const data = await getSettingsPageData(user.id);
  if (!data) redirect("/admin/login?next=%2Fadmin%2Fsettings");

  return (
    <div>
      <AdminPageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Manage your profile, default service fee and GST, GSTIN, cancellation policy and booking notification email. Changes to fees and taxes apply to new quotes and bookings immediately."
      />
      <SettingsForm
        initialProfile={data.profile}
        initialSettings={data.settings}
        canEditWorkspace={data.canEditWorkspace}
      />
    </div>
  );
}
