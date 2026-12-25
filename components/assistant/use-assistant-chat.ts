"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ASSISTANT_FALLBACK_MESSAGE, TOOL_STATUS_LABELS } from "@/lib/ai/faq";
import { extractSseEvents } from "@/lib/ai/sse";
import type {
  AssistantLink,
  AssistantPage,
  AssistantSseEvent,
} from "@/lib/validation/assistant";

export type AssistantChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  links: AssistantLink[];
  sources: string[];
  status: "streaming" | "done" | "error";
  toolLabel: string | null;
  errorCode: string | null;
  needsEmailFor: string | null;
};

export type AssistantPageContext = {
  page: AssistantPage;
  listingSlug?: string;
  bookingReference?: string;
};

type VerifiedLookup = { reference: string; email: string };

type SendOptions = {
  email?: string;
  addUserBubble?: boolean;
};

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `m-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

function isSafeClientHref(href: string): boolean {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//");
}

const INTERNAL_ERROR_MESSAGE = "Something went wrong on our side. Please try again.";
const INTERRUPTED_MESSAGE = "The response was interrupted. Please try again.";

/**
 * Browser state for "Ask RoHouse": streams SSE from POST /api/assistant/chat,
 * keeps the conversation id, and holds the verified lookup email in memory
 * only (never rendered in chat text or stored).
 */
export function useAssistantChat(params: {
  pageContext: AssistantPageContext;
  enabled: boolean;
}) {
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [verifiedLookup, setVerifiedLookup] = useState<VerifiedLookup | null>(null);
  const { pageContext, enabled } = params;

  const conversationIdRef = useRef<string | null>(null);
  const verifiedEmailRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const streamingRef = useRef(false);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const patchMessage = useCallback(
    (id: string, updater: (message: AssistantChatMessage) => AssistantChatMessage) => {
      setMessages((current) =>
        current.map((message) => (message.id === id ? updater(message) : message)),
      );
    },
    [],
  );

  const sendInternal = useCallback(
    async (text: string, options: SendOptions = {}) => {
      const trimmed = text.trim();
      if (!trimmed || !enabled) return;
      if (streamingRef.current) return;

      streamingRef.current = true;
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const assistantId = newId();
      const addUserBubble = options.addUserBubble !== false;

      setMessages((current) => [
        ...current,
        ...(addUserBubble
          ? [
              {
                id: newId(),
                role: "user" as const,
                text: trimmed,
                links: [],
                sources: [],
                status: "done" as const,
                toolLabel: null,
                errorCode: null,
                needsEmailFor: null,
              },
            ]
          : []),
        {
          id: assistantId,
          role: "assistant",
          text: "",
          links: [],
          sources: [],
          status: "streaming",
          toolLabel: null,
          errorCode: null,
          needsEmailFor: null,
        },
      ]);
      setStreamingId(assistantId);

      const email = options.email ?? verifiedEmailRef.current ?? undefined;
      const context = pageContext;
      const isCurrent = () =>
        requestSeqRef.current === seq && !controller.signal.aborted;

      const finishWithError = (code: string, errorMessage: string) => {
        if (!isCurrent()) return;
        patchMessage(assistantId, (current) => ({
          ...current,
          status: "error",
          toolLabel: null,
          errorCode: code,
          text:
            current.text ||
            (code === "ASSISTANT_UNAVAILABLE"
              ? ASSISTANT_FALLBACK_MESSAGE
              : errorMessage),
        }));
      };

      try {
        const response = await fetch("/api/assistant/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: conversationIdRef.current,
            message: trimmed,
            context: {
              page: context.page,
              ...(context.listingSlug ? { listingSlug: context.listingSlug } : {}),
              ...(context.bookingReference
                ? { bookingReference: context.bookingReference }
                : {}),
              ...(email ? { email } : {}),
            },
          }),
        });

        if (!response.ok) {
          let code = "INTERNAL";
          let message = INTERNAL_ERROR_MESSAGE;
          try {
            const payload = (await response.json()) as {
              error?: { code?: unknown; message?: unknown };
            };
            if (typeof payload.error?.code === "string") code = payload.error.code;
            if (typeof payload.error?.message === "string" && payload.error.message) {
              message = payload.error.message;
            }
          } catch {
            // Non-JSON error body — keep the generic message.
          }
          finishWithError(code, message);
          return;
        }

        const contentType = response.headers.get("content-type") ?? "";
        if (!response.body || !contentType.includes("text/event-stream")) {
          finishWithError("INTERNAL", INTERNAL_ERROR_MESSAGE);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let sawDone = false;

        const handleEvent = (event: AssistantSseEvent) => {
          if (!isCurrent()) return;
          if (event.event === "token") {
            const piece = event.data.text;
            if (typeof piece === "string" && piece.length > 0) {
              patchMessage(assistantId, (message) => ({
                ...message,
                text: message.text + piece,
              }));
            }
            return;
          }
          if (event.event === "tool") {
            const name = event.data.name;
            patchMessage(assistantId, (message) => ({
              ...message,
              toolLabel: TOOL_STATUS_LABELS[name] ?? "Checking RoHouse data…",
            }));
            return;
          }
          if (event.event === "done") {
            sawDone = true;
            const data = event.data;
            if (typeof data.conversationId === "string" && data.conversationId) {
              conversationIdRef.current = data.conversationId;
            }
            patchMessage(assistantId, (message) => ({
              ...message,
              status: "done",
              toolLabel: null,
              links: Array.isArray(data.links)
                ? data.links.filter(
                    (link) =>
                      link &&
                      typeof link.label === "string" &&
                      typeof link.href === "string" &&
                      isSafeClientHref(link.href),
                  )
                : [],
              sources: Array.isArray(data.sources)
                ? data.sources.filter(
                    (source): source is string => typeof source === "string",
                  )
                : [],
              needsEmailFor:
                typeof data.needsEmailFor === "string" && data.needsEmailFor
                  ? data.needsEmailFor
                  : null,
            }));
            return;
          }
          if (event.event === "error") {
            sawDone = true;
            const code = event.data.code;
            const message =
              code === "ASSISTANT_UNAVAILABLE"
                ? ASSISTANT_FALLBACK_MESSAGE
                : event.data.message || INTERNAL_ERROR_MESSAGE;
            finishWithError(code, message);
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!isCurrent()) return;
          buffer += decoder.decode(value, { stream: true });
          const { events, rest } = extractSseEvents(buffer);
          buffer = rest;
          for (const parsed of events) {
            handleEvent(parsed as AssistantSseEvent);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          const { events } = extractSseEvents(`${buffer}\n\n`);
          for (const parsed of events) {
            handleEvent(parsed as AssistantSseEvent);
          }
        }

        if (!sawDone && isCurrent()) {
          setMessages((current) =>
            current.map((message) => {
              if (message.id !== assistantId) return message;
              if (message.text.trim()) {
                return { ...message, status: "done", toolLabel: null };
              }
              return {
                ...message,
                status: "error",
                toolLabel: null,
                errorCode: "INTERNAL",
                text: INTERRUPTED_MESSAGE,
              };
            }),
          );
        }
      } catch (error) {
        if (controller.signal.aborted || !isCurrent()) return;
        void error;
        finishWithError("ASSISTANT_UNAVAILABLE", ASSISTANT_FALLBACK_MESSAGE);
      } finally {
        if (requestSeqRef.current === seq) {
          streamingRef.current = false;
          setStreamingId(null);
        }
      }
    },
    [enabled, pageContext, patchMessage],
  );

  const sendMessage = useCallback(
    (text: string) => {
      void sendInternal(text);
    },
    [sendInternal],
  );

  /** Re-ask the last question with the email supplied for that booking lookup. */
  const verifyEmail = useCallback(
    (reference: string, email: string) => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return;
      if (streamingRef.current) return;

      verifiedEmailRef.current = normalized;
      setVerifiedLookup({ reference, email: normalized });

      const lastUser = [...messages]
        .reverse()
        .find((message) => message.role === "user");
      if (!lastUser) return;
      void sendInternal(lastUser.text, {
        email: normalized,
        addUserBubble: false,
      });
    },
    [messages, sendInternal],
  );

  const clear = useCallback(() => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    streamingRef.current = false;
    conversationIdRef.current = null;
    verifiedEmailRef.current = null;
    setVerifiedLookup(null);
    setStreamingId(null);
    setMessages([]);
  }, []);

  const lastError = [...messages]
    .reverse()
    .find((message) => message.role === "assistant" && message.status === "error");
  const isUnavailable =
    !enabled ||
    lastError?.errorCode === "ASSISTANT_UNAVAILABLE" ||
    lastError?.errorCode === "RATE_LIMITED";

  return {
    messages,
    isStreaming: streamingId !== null,
    isUnavailable,
    verifiedLookup,
    sendMessage,
    verifyEmail,
    clear,
  };
}
