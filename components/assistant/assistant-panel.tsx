"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ChatMessage } from "@/components/assistant/chat-message";
import { SuggestedChips } from "@/components/assistant/suggested-chips";
import {
  useAssistantChat,
  type AssistantPageContext,
} from "@/components/assistant/use-assistant-chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ASSISTANT_FALLBACK_MESSAGE,
  FALLBACK_FAQ_ITEMS,
  SUPPORT_EMAIL,
  getSuggestedChips,
} from "@/lib/ai/faq";

const MAX_MESSAGE_LENGTH = 600;

export type AssistantPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enabled: boolean;
  pageContext: AssistantPageContext;
};

export function AssistantPanel({
  open,
  onOpenChange,
  enabled,
  pageContext,
}: AssistantPanelProps) {
  const {
    messages,
    isStreaming,
    isUnavailable,
    verifiedLookup,
    sendMessage,
    verifyEmail,
    clear,
  } = useAssistantChat({ pageContext, enabled });
  const [input, setInput] = useState("");
  const inputId = useId();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const chips = getSuggestedChips(pageContext.page);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming || !enabled) return;
    setInput("");
    sendMessage(trimmed);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
        data-testid="assistant-panel"
      >
        <SheetHeader className="shrink-0 gap-0 border-b border-border px-4 py-3.5 pr-12">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Sparkles className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="font-display text-lg leading-tight">
                Ask RoHouse
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-xs leading-snug">
                Booking help from live RoHouse data.
              </SheetDescription>
            </div>
            {messages.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Start a new conversation"
                onClick={clear}
                disabled={isStreaming}
              >
                <RefreshCw className="size-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
        </SheetHeader>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
        >
          <div
            className="flex flex-col gap-4"
            role="log"
            aria-live="polite"
            aria-label="Assistant conversation"
            data-testid="assistant-messages"
          >
            {messages.length === 0 ? (
              <>
                <Greeting />
                {enabled ? (
                  <SuggestedChips
                    chips={chips}
                    onSelect={sendMessage}
                    disabled={isStreaming}
                  />
                ) : null}
              </>
            ) : (
              messages.map((message) => (
                <ChatMessage
                  key={message.id}
                  message={message}
                  isStreaming={isStreaming}
                  canVerifyEmail={
                    message.needsEmailFor
                      ? verifiedLookup?.reference !== message.needsEmailFor
                      : false
                  }
                  onVerifyEmail={verifyEmail}
                />
              ))
            )}
          </div>

          {enabled && messages.length > 0 && !isStreaming ? (
            <div className="mt-4">
              <SuggestedChips
                chips={chips}
                onSelect={sendMessage}
                disabled={isStreaming}
                compact
              />
            </div>
          ) : null}

          {!enabled ? (
            <div className="mt-4">
              <FallbackFaq showNotice />
            </div>
          ) : null}

          {enabled && isUnavailable ? (
            <div className="mt-4">
              <FallbackFaq />
            </div>
          ) : null}
        </div>

        {enabled ? (
          <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor={inputId} className="sr-only">
                Ask RoHouse a question
              </label>
              <Input
                id={inputId}
                name="message"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder="Type your question…"
                autoComplete="off"
                enterKeyHint="send"
                disabled={isStreaming}
                aria-describedby={`${inputId}-disclaimer`}
                className="h-10 flex-1"
              />
              <Button
                type="submit"
                size="icon"
                className="size-10 shrink-0"
                aria-label="Send message"
                disabled={isStreaming || input.trim().length === 0}
              >
                {isStreaming ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="size-4" aria-hidden />
                )}
              </Button>
            </form>
            <p
              id={`${inputId}-disclaimer`}
              className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground"
            >
              <ShieldCheck className="mt-0.5 size-3 shrink-0" aria-hidden />
              Answered by a local AI from RoHouse data — confirm details on your booking
              page.
            </p>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Greeting() {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Sparkles className="size-3.5" aria-hidden />
      </span>
      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-muted/70 px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
        Hi! Ask me about a stay, a booking, or policies. I can check availability, exact
        prices, cancellation rules, and your own booking status.
      </div>
    </div>
  );
}

function FallbackFaq({ showNotice = false }: { showNotice?: boolean }) {
  return (
    <div
      className="rounded-2xl border border-border bg-card p-3.5 text-xs"
      data-testid="assistant-fallback"
    >
      {showNotice ? (
        <p className="flex items-start gap-2 font-medium text-foreground">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          {ASSISTANT_FALLBACK_MESSAGE}
        </p>
      ) : null}
      <p
        className={`text-[11px] font-semibold tracking-wide text-muted-foreground uppercase ${
          showNotice ? "mt-3" : ""
        }`}
      >
        Common questions
      </p>
      <ul className="mt-2 space-y-2.5">
        {FALLBACK_FAQ_ITEMS.map((item) => (
          <li key={item.question}>
            <p className="font-medium text-foreground">{item.question}</p>
            <p className="mt-0.5 leading-relaxed text-muted-foreground">
              {item.answer}
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-2.5">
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
  );
}

export default AssistantPanel;
