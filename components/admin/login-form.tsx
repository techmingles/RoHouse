"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { RoofGlyph } from "@/components/brand/roof-glyph";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";

const DEMO_ACCOUNTS = [
  { label: "Admin", email: "admin@rohouse.test", password: "Admin123!" },
  { label: "Manager", email: "manager@rohouse.test", password: "Manager123!" },
] as const;

function messageForCode(code: string | undefined): string {
  if (code === "rate_limited") {
    return "Too many sign-in attempts. Please wait a few minutes and try again.";
  }
  if (code === "not_authorised") {
    return "This account doesn't have admin access. Use an ADMIN or MANAGER account.";
  }
  return "That email and password combination didn't match our records.";
}

export function LoginForm({
  next,
  initialError,
}: {
  next: string;
  initialError: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const result = await signIn("credentials", {
        redirect: false,
        email: email.trim(),
        password,
      });
      if (!result || result.error) {
        setError(messageForCode(result?.code));
        setPending(false);
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError("We couldn't sign you in right now. Please try again.");
      setPending(false);
    }
  }

  function fillDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
  }

  return (
    <div className="w-full max-w-md">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
        <div className="flex items-center gap-2.5">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <RoofGlyph className="size-6" />
          </span>
          <div>
            <p className="text-base font-semibold tracking-tight text-foreground">
              {APP_NAME}
            </p>
            <p className="text-xs text-muted-foreground">{APP_TAGLINE}</p>
          </div>
        </div>

        <h1 className="mt-6 font-display text-3xl leading-tight tracking-tight text-foreground">
          Admin sign in
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Sign in to manage listings, rates and bookings. This console is separate from
          guest accounts.
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="admin-email">Email</Label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@rohouse.test"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-10 pl-8"
                aria-invalid={Boolean(error) && email.trim() === ""}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="admin-password">Password</Label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="admin-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-10 pr-10 pl-8"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden />
                ) : (
                  <Eye className="size-4" aria-hidden />
                )}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            className="mt-1 h-10 w-full"
            disabled={pending}
          >
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Signing in...
              </>
            ) : (
              "Sign in to admin"
            )}
          </Button>
        </form>

        <div className="mt-6 rounded-xl border border-dashed border-border bg-muted/40 p-3.5">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Demo accounts
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <li
                key={account.email}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {account.label}{" "}
                    <span className="font-normal text-muted-foreground">
                      {account.email}
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {account.password}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => fillDemo(account)}
                >
                  Use
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p className="mt-4 text-center text-xs text-muted-foreground">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back to {APP_NAME}
        </Link>
      </p>
    </div>
  );
}
