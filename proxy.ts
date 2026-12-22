import { NextResponse } from "next/server";
import { auth, isAdminRole } from "@/lib/auth";

/**
 * Next 16 Proxy (formerly `middleware.ts`): first-line auth guard for the
 * admin console and admin API. Auth.js wraps this handler so `req.auth`
 * carries the decoded JWT session.
 *
 * Defense in depth: every admin route handler still calls `requireRole()` and
 * the admin panel layout calls `requireAdminPage()`.
 */
export default auth((req) => {
  const { nextUrl } = req;
  const { pathname } = nextUrl;
  const isApi = pathname.startsWith("/api/admin");
  const isLogin = pathname === "/admin/login";
  const user = req.auth?.user;
  const isAdmin = Boolean(user?.id && isAdminRole(user.role));

  if (isLogin) {
    // Signed-in admins have no reason to see the login form.
    if (isAdmin) return NextResponse.redirect(new URL("/admin", nextUrl));
    return NextResponse.next();
  }

  if (!user?.id) {
    if (isApi) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } },
        { status: 401 },
      );
    }
    const loginUrl = new URL("/admin/login", nextUrl);
    loginUrl.searchParams.set("next", `${pathname}${nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (!isAdmin) {
    if (isApi) {
      return NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "You don't have permission to access the admin console.",
          },
        },
        { status: 403 },
      );
    }
    const loginUrl = new URL("/admin/login", nextUrl);
    loginUrl.searchParams.set("error", "forbidden");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
