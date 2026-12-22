import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/auth-guard";
import { AdminShell } from "@/components/admin/admin-shell";

/**
 * Server gate for the admin panel. Reads the Auth.js session (dynamic) and
 * redirects signed-out/non-admin visitors to `/admin/login`; renders the
 * client shell around the panel content.
 */
export async function PanelGate({ children }: { children: ReactNode }) {
  const user = await requireAdminPage();
  return (
    <AdminShell user={{ name: user.name, email: user.email, role: user.role }}>
      {children}
    </AdminShell>
  );
}
