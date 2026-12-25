import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/login-form";

export const metadata: Metadata = {
  title: "Admin sign in",
  description: "Sign in to the RoHouse admin console.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Only same-origin admin paths are allowed as a post-login destination. */
function sanitizeNext(raw: string | undefined): string {
  if (!raw) return "/admin";
  if (!raw.startsWith("/admin") || raw.startsWith("//") || raw.includes("\\")) {
    return "/admin";
  }
  if (raw === "/admin/login" || raw.startsWith("/admin/login?")) return "/admin";
  return raw;
}

export default function AdminLoginPage({ searchParams }: PageProps) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-10 focus:outline-none"
    >
      <Suspense fallback={<LoginFallback />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function LoginFallback() {
  return (
    <div className="h-[620px] w-full max-w-md animate-pulse rounded-2xl border border-border bg-card" />
  );
}

async function LoginContent({ searchParams }: PageProps) {
  const params = await searchParams;
  const next = sanitizeNext(first(params.next));
  const rawError = first(params.error);
  const initialError =
    rawError === "forbidden"
      ? "That account doesn't have admin access. Sign in with an ADMIN or MANAGER account."
      : rawError
        ? "Please sign in to continue."
        : null;
  return <LoginForm next={next} initialError={initialError} />;
}
