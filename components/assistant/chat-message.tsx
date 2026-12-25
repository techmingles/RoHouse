"use client";

import Link from "next/link";
import { ArrowUpRight, Loader2, Mail, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { AssistantChatMessage } from "@/components/assistant/use-assistant-chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SUPPORT_EMAIL } from "@/lib/ai/faq";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ChatMessage({
  message,
  canVerifyEmail,
  isStreaming,
  onVerifyEmail,
}: {
  message: AssistantChatMessage;
  canVerifyEmail: boolean;
  isStreaming: boolean;
  onVerifyEmail: (reference: string, email: string) => void;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-primary-foreground">
          {message.text}
        </div>
      </div>
    );
  }

  const firstLink = message.links[0];
  const isError = message.status === "error";
  const showEmailForm =
    message.status === "done" &&
    Boolean(message.needsEmailFor) &&
    canVerifyEmail &&
    !isStreaming;

  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Sparkles className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div
          className={`max-w-[92%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap ${
            isError
              ? "border border-warning/40 bg-warning/10 text-foreground"
              : "bg-muted/70 text-foreground"
          }`}
          data-testid="assistant-message"
          data-status={message.status}
        >
          {message.text ? (
            message.text
          ) : message.status === "streaming" ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {message.toolLabel ?? "Thinking…"}
            </span>
          ) : null}
          {message.text && message.status === "streaming" && message.toolLabel ? (
            <span className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {message.toolLabel}
            </span>
          ) : null}
        </div>

        {isError ? (
          <div className="max-w-[92%] rounded-xl border border-border bg-card px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Need help right now?</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <Link
                href="/trips/lookup"
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
              >
                View your booking
                <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
              >
                <Mail className="size-3.5" aria-hidden />
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>
        ) : null}

        {message.status === "done" && firstLink ? (
          <div>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 rounded-full"
            >
              <Link href={firstLink.href}>
                {firstLink.label}
                <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </Button>
          </div>
        ) : null}

        {showEmailForm && message.needsEmailFor ? (
          <VerifyEmailForm
            reference={message.needsEmailFor}
            disabled={isStreaming}
            onSubmit={(email) => onVerifyEmail(message.needsEmailFor ?? "", email)}
          />
        ) : null}
      </div>
    </div>
  );
}

function VerifyEmailForm({
  reference,
  disabled,
  onSubmit,
}: {
  reference: string;
  disabled: boolean;
  onSubmit: (email: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = `assistant-booking-email-${reference}`;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) {
      setError("Enter the email address used for this booking.");
      return;
    }
    setError(null);
    onSubmit(trimmed);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-[92%] rounded-xl border border-border bg-card p-3"
      data-testid="assistant-email-form"
    >
      <label htmlFor={inputId} className="block text-xs font-medium text-foreground">
        Enter the email used for booking {reference}
      </label>
      <div className="mt-2 flex gap-2">
        <Input
          id={inputId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : `${inputId}-hint`}
          maxLength={254}
          className="h-9 min-w-0 flex-1 text-sm"
        />
        <Button
          type="submit"
          size="sm"
          disabled={disabled || email.trim().length === 0}
        >
          Verify
        </Button>
      </div>
      {error ? (
        <p
          id={`${inputId}-error`}
          className="mt-1.5 text-xs text-destructive"
          role="alert"
        >
          {error}
        </p>
      ) : (
        <p
          id={`${inputId}-hint`}
          className="mt-1.5 text-[11px] leading-snug text-muted-foreground"
        >
          Only used to verify this booking — never shown in chat or stored.
        </p>
      )}
    </form>
  );
}
