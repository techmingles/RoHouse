"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { signOut } from "next-auth/react";
import { toast } from "sonner";
import {
  Bell,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import { RoofGlyph } from "@/components/brand/roof-glyph";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

export type AdminShellUser = {
  name: string;
  email: string;
  role: "ADMIN" | "MANAGER";
};

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  adminOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard, exact: true },
  { label: "Listings", href: "/admin/listings", icon: Building2 },
  { label: "Bookings", href: "/admin/bookings", icon: CalendarCheck },
  { label: "Calendar", href: "/admin/calendar", icon: CalendarDays },
  { label: "Guests", href: "/admin/guests", icon: Users },
  {
    label: "Assistant logs",
    href: "/admin/assistant",
    icon: Sparkles,
    adminOnly: true,
  },
  { label: "Settings", href: "/admin/settings", icon: Settings },
];

const ROLE_LABEL: Record<AdminShellUser["role"], string> = {
  ADMIN: "Administrator",
  MANAGER: "Property manager",
};

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "RH"
  );
}

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function NavLinks({
  pathname,
  role,
  onNavigate,
}: {
  pathname: string;
  role: AdminShellUser["role"];
  onNavigate?: () => void;
}) {
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || role === "ADMIN");
  return (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                active ? "text-primary" : "text-muted-foreground",
              )}
              aria-hidden
            />
            <span className="flex-1">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function SidebarBody({
  user,
  pathname,
  onNavigate,
}: {
  user: AdminShellUser;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-5">
        <Link
          href="/admin"
          onClick={onNavigate}
          className="flex items-center gap-2 text-foreground"
        >
          <RoofGlyph className="size-7 text-primary" />
          <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
          <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-primary uppercase">
            Admin
          </span>
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <NavLinks pathname={pathname} role={user.role} onNavigate={onNavigate} />
        <div className="mt-6 px-1">
          <Button asChild size="sm" className="w-full justify-center">
            <Link href="/admin/listings/new" onClick={onNavigate}>
              <Plus className="size-4" aria-hidden />
              New listing
            </Link>
          </Button>
        </div>
      </div>
      <div className="border-t border-sidebar-border p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
            {initials(user.name)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {ROLE_LABEL[user.role]}
            </p>
          </div>
        </div>
        <Link
          href="/"
          onClick={onNavigate}
          className="mt-3 flex items-center gap-2 px-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ExternalLink className="size-3.5" aria-hidden />
          View public site
        </Link>
      </div>
    </div>
  );
}

/**
 * Admin console chrome: 248px sidebar on desktop, sticky topbar, mobile Sheet
 * navigation and an avatar menu with sign-out.
 */
export function AdminShell({
  user,
  children,
}: {
  user: AdminShellUser;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/admin";
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background">
      <aside
        aria-label="Admin sidebar"
        className="sticky top-0 hidden h-screen w-[248px] shrink-0 border-r border-sidebar-border bg-sidebar lg:block"
      >
        <SidebarBody user={user} pathname={pathname} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[280px] max-w-[85vw] gap-0 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Admin navigation</SheetTitle>
            <SheetDescription>Move between admin console sections.</SheetDescription>
          </SheetHeader>
          <SidebarBody
            user={user}
            pathname={pathname}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-sm lg:px-8">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="size-5" aria-hidden />
            </Button>
            <Link
              href="/admin"
              className="flex items-center gap-2 text-foreground lg:hidden"
            >
              <RoofGlyph className="size-6 text-primary" />
              <span className="text-base font-semibold tracking-tight">{APP_NAME}</span>
            </Link>
            <p className="hidden text-sm text-muted-foreground lg:block">
              Manage stays, rates and bookings across India.
            </p>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() => toast("You're all caught up - no new notifications.")}
            >
              <Bell className="size-[18px]" aria-hidden />
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="hidden sm:inline-flex"
            >
              <Link href="/" target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" aria-hidden />
                View site
              </Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-full border border-transparent p-0.5 pr-1.5 transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
                  >
                    {initials(user.name)}
                  </span>
                  <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
                  <span className="sr-only">Account menu</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                  <p className="text-sm font-medium text-foreground">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                  <p className="mt-1 text-xs text-primary">{ROLE_LABEL[user.role]}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/" target="_blank" rel="noreferrer">
                    <ExternalLink className="size-4" aria-hidden />
                    View public site
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => {
                    void signOut({ redirectTo: "/admin/login" });
                  }}
                >
                  <LogOut className="size-4" aria-hidden />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
          <div className="mx-auto w-full max-w-[1200px] p-6 lg:p-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
