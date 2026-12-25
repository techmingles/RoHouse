import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { Search, ShieldAlert, Sparkles } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAssistantConversations } from "@/lib/ai/conversation";
import { currentAdmin } from "@/lib/auth-guard";
import { cn, formatDateTimeIST } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Assistant logs",
  description: "Inspect recent Ask RoHouse conversations for quality and safety.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AdminAssistantPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<AssistantLogsSkeleton />}>
      <AssistantLogsContent searchParams={searchParams} />
    </Suspense>
  );
}

function AssistantLogsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="mb-6 space-y-2">
        <div className="h-4 w-20 animate-pulse rounded bg-muted" />
        <div className="h-9 w-56 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted" />
      </div>
      <div className="h-[68px] animate-pulse rounded-xl bg-muted" />
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="h-44 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

async function AssistantLogsContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  // searchParams was awaited above; mark dynamic IO before cookie/DB reads.
  await io();
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login?next=%2Fadmin%2Fassistant");

  if (admin.role !== "ADMIN") {
    return (
      <div>
        <AdminPageHeader
          eyebrow="Support"
          title="Assistant logs"
          description="Review recent Ask RoHouse conversations for quality and safety."
        />
        <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-warning/10 text-warning">
            <ShieldAlert className="size-5" aria-hidden />
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            Administrators only
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Assistant conversation logs can be viewed by workspace administrators only.
          </p>
          <Link
            href="/admin"
            className={cn(buttonVariants({ variant: "outline" }), "mt-5 h-9 px-4")}
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  const q = firstParam(params.q).trim().slice(0, 120);
  const rawLimit = firstParam(params.limit);
  const limit = /^\d+$/.test(rawLimit) ? Number.parseInt(rawLimit, 10) : undefined;
  const { data, meta } = await listAssistantConversations({ q, limit });

  return (
    <div>
      <AdminPageHeader
        eyebrow="Support"
        title="Assistant logs"
        description="Recent Ask RoHouse conversations for quality and safety review. Emails, phone numbers, payment ids and tool arguments are redacted before storage and again here."
      />

      <form
        method="get"
        action="/admin/assistant"
        className="rounded-xl border border-border bg-card p-4 shadow-sm"
        role="search"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <label htmlFor="admin-assistant-search" className="sr-only">
              Search assistant conversations
            </label>
            <Input
              id="admin-assistant-search"
              name="q"
              type="search"
              defaultValue={meta.q}
              placeholder="Search messages, tools or user emails"
              className="h-9 pl-9"
              autoComplete="off"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" className="h-9 px-4">
              Search
            </Button>
            {meta.q ? (
              <Link
                href="/admin/assistant"
                className={cn(buttonVariants({ variant: "ghost" }), "h-9 px-3")}
              >
                Clear
              </Link>
            ) : null}
          </div>
        </div>
      </form>

      <p className="mt-4 text-xs text-muted-foreground" aria-live="polite">
        Showing {data.length} of {meta.total}{" "}
        {meta.total === 1 ? "conversation" : "conversations"}
        {meta.q ? ` matching “${meta.q}”` : ""}.
      </p>

      {data.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            {meta.q
              ? "No conversations match that search"
              : "No assistant conversations yet"}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {meta.q
              ? "Try a different keyword, tool name or email address."
              : "Guest conversations with Ask RoHouse will appear here automatically."}
          </p>
          {meta.q ? (
            <Link
              href="/admin/assistant"
              className={cn(buttonVariants({ variant: "outline" }), "mt-5 h-9 px-4")}
            >
              Clear search
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {data.map((conversation) => (
            <article
              key={conversation.id}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {conversation.guestLabel}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {conversation.userEmail ?? "Anonymous guest session"} ·{" "}
                    {conversation.messageCount}{" "}
                    {conversation.messageCount === 1 ? "message" : "messages"}
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p>{formatDateTimeIST(conversation.updatedAt)}</p>
                  <p className="font-mono">#{conversation.id.slice(0, 8)}</p>
                </div>
              </header>
              <div className="divide-y divide-border">
                {conversation.messages.map((message) => (
                  <div key={message.id} className="px-4 py-2.5 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-semibold tracking-wide text-foreground/80 uppercase">
                        {message.role}
                      </span>
                      {message.toolName ? (
                        <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[10px] text-primary">
                          {message.toolName}
                        </span>
                      ) : null}
                      <span>{formatDateTimeIST(message.createdAt)}</span>
                    </div>
                    {message.role === "tool" ? (
                      <pre className="mt-1 overflow-x-auto rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">
                        {JSON.stringify(message.toolArgs ?? {})}
                      </pre>
                    ) : (
                      <p className="mt-1 leading-relaxed break-words whitespace-pre-wrap text-foreground">
                        {message.content || "—"}
                      </p>
                    )}
                  </div>
                ))}
                {conversation.messages.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted-foreground">
                    No messages.
                  </p>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
