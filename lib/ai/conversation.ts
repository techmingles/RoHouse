import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { AgentHistoryMessage, RecordedToolCall } from "@/lib/ai/agent";
import { redactPII, redactToolArgs } from "@/lib/ai/safety";
import { ASSISTANT_MAX_MESSAGE_LENGTH } from "@/lib/validation/assistant";

/**
 * Conversation persistence + session ownership for "Ask RoHouse".
 *
 * - Anonymous guests are scoped by an httpOnly cookie session id; signed-in
 *   users by their user id. A conversation id is only honoured when it belongs
 *   to the same session (otherwise a fresh conversation is started).
 * - Every stored message is PII-redacted before insert: emails, Indian phone
 *   numbers and payment ids never land in `assistant_messages` (content or
 *   `tool_args`).
 */

export const ASSISTANT_SESSION_COOKIE = "rh_assistant_sid";
export const ASSISTANT_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const ASSISTANT_HISTORY_LIMIT = 12;
const ASSISTANT_REPLY_STORAGE_MAX = 4000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AssistantSession = {
  /** Stable key used to own conversations (`user:<id>` or `anon:<sid>`). */
  sessionKey: string;
  userId: string | null;
  /** New anonymous session id to set as a cookie, or null when unchanged. */
  setCookieValue: string | null;
};

/** Resolve the conversation owner from the signed-in user or the session cookie. */
export function resolveAssistantSession(params: {
  cookieValue?: string | null;
  userId?: string | null;
}): AssistantSession {
  const userId = params.userId?.trim() || null;
  if (userId) {
    return { sessionKey: `user:${userId}`, userId, setCookieValue: null };
  }
  const existing = params.cookieValue?.trim() ?? "";
  if (UUID_RE.test(existing)) {
    return { sessionKey: `anon:${existing}`, userId: null, setCookieValue: null };
  }
  const sid = randomUUID();
  return { sessionKey: `anon:${sid}`, userId: null, setCookieValue: sid };
}

/** Build the `Set-Cookie` value for a freshly issued anonymous session id. */
export function buildAssistantSessionCookie(sid: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ASSISTANT_SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ASSISTANT_SESSION_MAX_AGE_SECONDS}${secure}`;
}

/** Redact + trim text before storing it in `assistant_messages`. */
export function sanitizeForStorage(text: string, maxLength: number): string {
  return redactPII(text).slice(0, maxLength);
}

export type ConversationDb = {
  assistantConversation: Pick<
    typeof prisma.assistantConversation,
    "create" | "findUnique"
  >;
  assistantMessage: Pick<typeof prisma.assistantMessage, "create" | "findMany">;
};

export type BeginAssistantTurnResult = {
  conversationId: string;
  history: AgentHistoryMessage[];
};

/**
 * Validate conversation ownership (fresh conversation when missing/foreign),
 * load redacted history, then persist the redacted user message.
 */
export async function beginAssistantTurn(params: {
  conversationId?: string | null;
  session: AssistantSession;
  message: string;
  db?: ConversationDb;
}): Promise<BeginAssistantTurnResult> {
  const db = params.db ?? prisma;
  let conversationId: string | null = null;
  let history: AgentHistoryMessage[] = [];

  const candidate = params.conversationId?.trim() ?? "";
  if (UUID_RE.test(candidate)) {
    const existing = await db.assistantConversation.findUnique({
      where: { id: candidate },
      select: { id: true, sessionKey: true, userId: true },
    });
    const owned =
      existing !== null &&
      (existing.sessionKey === params.session.sessionKey ||
        (params.session.userId !== null && existing.userId === params.session.userId));

    if (owned) {
      conversationId = existing.id;
      const rows = await db.assistantMessage.findMany({
        where: { conversationId, role: { in: ["user", "assistant"] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: ASSISTANT_HISTORY_LIMIT,
        select: { role: true, content: true },
      });
      history = rows
        .reverse()
        .map((row) => ({
          role: row.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: row.content,
        }))
        .filter((row) => row.content.trim().length > 0);
    }
  }

  if (!conversationId) {
    const created = await db.assistantConversation.create({
      data: {
        sessionKey: params.session.sessionKey,
        userId: params.session.userId,
      },
      select: { id: true },
    });
    conversationId = created.id;
  }

  await db.assistantMessage.create({
    data: {
      conversationId,
      role: "user",
      content: sanitizeForStorage(params.message, ASSISTANT_MAX_MESSAGE_LENGTH * 2),
    },
  });

  return { conversationId, history };
}

/**
 * Persist tool-call audit rows (name + redacted args, never raw outputs) and
 * the final redacted assistant reply.
 */
export async function finishAssistantTurn(params: {
  conversationId: string;
  text: string;
  toolCalls: readonly RecordedToolCall[];
  db?: ConversationDb;
}): Promise<void> {
  const db = params.db ?? prisma;

  for (const call of params.toolCalls) {
    await db.assistantMessage.create({
      data: {
        conversationId: params.conversationId,
        role: "tool",
        content: "",
        toolName: call.name.slice(0, 80),
        toolArgs: redactToolArgs(call.redactedArgs) as Prisma.InputJsonValue,
      },
    });
  }

  await db.assistantMessage.create({
    data: {
      conversationId: params.conversationId,
      role: "assistant",
      content: sanitizeForStorage(
        params.text || "I couldn't find that information.",
        ASSISTANT_REPLY_STORAGE_MAX,
      ),
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin QA view (ADMIN-only) — always re-redacted and bounded
// ─────────────────────────────────────────────────────────────────────────────

export type AssistantLogMessage = {
  id: string;
  role: string;
  content: string;
  toolName: string | null;
  toolArgs: unknown;
  createdAt: string;
};

export type AssistantLogConversation = {
  id: string;
  channel: string;
  guestLabel: string;
  userEmail: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  messages: AssistantLogMessage[];
};

export const ASSISTANT_LOG_DEFAULT_LIMIT = 20;
export const ASSISTANT_LOG_MAX_LIMIT = 50;
const ASSISTANT_LOG_CONTENT_MAX = 2000;

/** Recent assistant conversations with redacted content/tool args for QA. */
export async function listAssistantConversations(params: {
  q?: string;
  limit?: number;
}): Promise<{
  data: AssistantLogConversation[];
  meta: { total: number; limit: number; q: string };
}> {
  const q = (params.q ?? "").trim().slice(0, 120);
  const limit = Math.min(
    ASSISTANT_LOG_MAX_LIMIT,
    Math.max(1, Number.isFinite(params.limit) ? Math.floor(params.limit ?? 0) : 0) ||
      ASSISTANT_LOG_DEFAULT_LIMIT,
  );

  const where: Prisma.AssistantConversationWhereInput = q
    ? {
        OR: [
          {
            messages: {
              some: { content: { contains: q, mode: "insensitive" } },
            },
          },
          {
            messages: {
              some: { toolName: { contains: q, mode: "insensitive" } },
            },
          },
          {
            user: {
              is: {
                OR: [
                  { email: { contains: q, mode: "insensitive" } },
                  { name: { contains: q, mode: "insensitive" } },
                ],
              },
            },
          },
        ],
      }
    : {};

  const [total, rows] = await Promise.all([
    prisma.assistantConversation.count({ where }),
    prisma.assistantConversation.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: {
        id: true,
        channel: true,
        createdAt: true,
        updatedAt: true,
        userId: true,
        user: { select: { name: true, email: true } },
        _count: { select: { messages: true } },
        messages: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 100,
          select: {
            id: true,
            role: true,
            content: true,
            toolName: true,
            toolArgs: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);

  const data: AssistantLogConversation[] = rows.map((row) => ({
    id: row.id,
    channel: row.channel,
    guestLabel: row.user ? row.user.name || "Signed-in user" : "Guest session",
    userEmail: row.user?.email ?? null,
    messageCount: row._count.messages,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    messages: row.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: redactPII(message.content).slice(0, ASSISTANT_LOG_CONTENT_MAX),
      toolName: message.toolName,
      toolArgs:
        message.toolArgs === null || message.toolArgs === undefined
          ? null
          : redactToolArgs(message.toolArgs),
      createdAt: message.createdAt.toISOString(),
    })),
  }));

  return { data, meta: { total, limit, q } };
}
