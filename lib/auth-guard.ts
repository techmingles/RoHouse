import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ADMIN_ROLES, auth, isAdminRole, type AdminRole } from "@/lib/auth";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
};

export type RequireRoleResult =
  { ok: true; user: SessionUser } | { ok: false; response: NextResponse };

function sessionUserFrom(user: {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  role?: unknown;
}): SessionUser | null {
  if (!user.id || !isAdminRole(user.role)) return null;
  return {
    id: user.id,
    name: user.name || user.email || "Admin",
    email: user.email ?? "",
    role: user.role,
  };
}

/** Current signed-in admin (ADMIN or MANAGER), or null. For server components. */
export async function currentAdmin(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user) return null;
  return sessionUserFrom(user);
}

/**
 * Second-layer guard for route handlers and server actions.
 * Returns 401 `UNAUTHORIZED` when signed out and 403 `FORBIDDEN` when the
 * session's role is not in `allowed` (defaults to ADMIN + MANAGER).
 *
 * Usage:
 *   const guard = await requireRole();
 *   if (!guard.ok) return guard.response;
 *   const actor = guard.user;
 */
export async function requireRole(
  allowed: readonly AdminRole[] = ADMIN_ROLES,
): Promise<RequireRoleResult> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Please sign in to continue.",
          },
        },
        { status: 401 },
      ),
    };
  }
  const resolved = sessionUserFrom(user);
  if (!resolved || !allowed.includes(resolved.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "You don't have permission to perform this action.",
          },
        },
        { status: 403 },
      ),
    };
  }
  return { ok: true, user: resolved };
}

/**
 * Page-level guard used by the admin panel layout. Redirects signed-out or
 * non-admin visitors to the separate admin login page.
 */
export async function requireAdminPage(): Promise<SessionUser> {
  const user = await currentAdmin();
  if (!user) redirect("/admin/login");
  return user;
}
