import type { NextRequest } from "next/server";
import { apiError, validationError } from "@/lib/api";
import { auth } from "@/lib/auth";
import { getWorkspaceFees } from "@/lib/admin/settings";
import { runAssistantTurn } from "@/lib/ai/agent";
import {
  ASSISTANT_SESSION_COOKIE,
  beginAssistantTurn,
  buildAssistantSessionCookie,
  finishAssistantTurn,
  resolveAssistantSession,
} from "@/lib/ai/conversation";
import { ASSISTANT_FALLBACK_MESSAGE } from "@/lib/ai/faq";
import {
  AssistantUnavailableError,
  getAiProvider,
  getAssistantConfig,
} from "@/lib/ai/provider";
import { encodeSseEvent } from "@/lib/ai/sse";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assistantChatRequestSchema } from "@/lib/validation/assistant";

const RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const INTERNAL_ERROR_MESSAGE = "Something went wrong on our side. Please try again.";

const encoder = new TextEncoder();

function createSseWriter(controller: ReadableStreamDefaultController<Uint8Array>) {
  let closed = false;
  return {
    send(event: string, data: unknown) {
      if (closed) return;
      try {
        controller.enqueue(encoder.encode(encodeSseEvent(event, data)));
      } catch {
        closed = true;
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        controller.close();
      } catch {
        // Client disconnected before the stream closed.
      }
    },
  };
}

function sseResponse(
  request: NextRequest,
  options: {
    cookieValue: string | null;
    run: (send: (event: string, data: unknown) => void) => Promise<void>;
  },
): Response {
  const headers = new Headers({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  if (options.cookieValue) {
    headers.append("Set-Cookie", buildAssistantSessionCookie(options.cookieValue));
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const writer = createSseWriter(controller);
      try {
        await options.run((event, data) => writer.send(event, data));
      } catch (error) {
        if (!(error instanceof AssistantUnavailableError)) {
          console.error("POST /api/assistant/chat stream failed", error);
        }
        if (!request.signal.aborted) {
          writer.send("error", {
            code:
              error instanceof AssistantUnavailableError
                ? "ASSISTANT_UNAVAILABLE"
                : "INTERNAL",
            message:
              error instanceof AssistantUnavailableError
                ? ASSISTANT_FALLBACK_MESSAGE
                : INTERNAL_ERROR_MESSAGE,
          });
        }
      } finally {
        writer.close();
      }
    },
  });

  return new Response(stream, { status: 200, headers });
}

/**
 * POST /api/assistant/chat — streaming read-only booking assistant.
 *
 * SSE events: `token` { text }, `tool` { name }, `done` { conversationId,
 * links, sources, needsEmailFor? }, `error` { code, message }.
 * Pre-stream failures use the standard JSON error envelope:
 * 422 validation, 429 RATE_LIMITED, 503 ASSISTANT_UNAVAILABLE.
 */
export async function POST(request: NextRequest) {
  const config = getAssistantConfig();

  const limit = checkRateLimit(`assistant:${getClientIp(request)}`, {
    limit: config.rateLimitPer10Min,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!limit.allowed) {
    const response = apiError(
      429,
      "RATE_LIMITED",
      "You've reached the assistant limit. Please wait a few minutes and try again.",
      { retryAfterSeconds: limit.retryAfterSeconds },
    );
    response.headers.set("Retry-After", String(limit.retryAfterSeconds));
    return response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(422, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fields: [{ path: "", message: "Request body must be valid JSON." }],
    });
  }

  const parsed = assistantChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  if (!config.enabled) {
    return apiError(503, "ASSISTANT_UNAVAILABLE", ASSISTANT_FALLBACK_MESSAGE);
  }

  const provider = getAiProvider(config);
  if (provider.isReachable) {
    let reachable = false;
    try {
      reachable = await provider.isReachable(Math.min(2500, config.timeoutMs));
    } catch {
      reachable = false;
    }
    if (!reachable) {
      return apiError(503, "ASSISTANT_UNAVAILABLE", ASSISTANT_FALLBACK_MESSAGE);
    }
  }

  const session = await auth();
  const userId = session?.user?.id ?? null;
  const assistantSession = resolveAssistantSession({
    cookieValue: request.cookies.get(ASSISTANT_SESSION_COOKIE)?.value ?? null,
    userId,
  });

  try {
    const [turn, fees] = await Promise.all([
      beginAssistantTurn({
        conversationId: parsed.data.conversationId ?? null,
        session: assistantSession,
        message: parsed.data.message,
      }),
      getWorkspaceFees(),
    ]);

    const context = parsed.data.context;
    const now = new Date();

    return sseResponse(request, {
      cookieValue: assistantSession.setCookieValue,
      run: async (send) => {
        const result = await runAssistantTurn({
          history: turn.history,
          userMessage: parsed.data.message,
          context: {
            page: context?.page,
            listingSlug: context?.listingSlug ?? null,
            bookingReference: context?.bookingReference ?? null,
            email: context?.email ?? null,
            guestId: userId,
            now,
            fees,
          },
          provider,
          maxToolCalls: config.maxToolCalls,
          maxOutputTokens: config.maxOutputTokens,
          timeoutMs: config.timeoutMs,
          signal: request.signal,
          onToken: (text) => send("token", { text }),
          onTool: (name) => send("tool", { name }),
        });

        try {
          await finishAssistantTurn({
            conversationId: turn.conversationId,
            text: result.text,
            toolCalls: result.toolCalls,
          });
        } catch (error) {
          console.error("assistant conversation persistence failed", error);
        }

        send("done", {
          conversationId: turn.conversationId,
          links: result.links,
          sources: result.sources,
          ...(result.needsEmailFor ? { needsEmailFor: result.needsEmailFor } : {}),
        });
      },
    });
  } catch (error) {
    console.error("POST /api/assistant/chat failed", error);
    return apiError(500, "INTERNAL", INTERNAL_ERROR_MESSAGE);
  }
}
