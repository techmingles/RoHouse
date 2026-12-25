import { todayInIST } from "@/lib/availability";
import { buildKnowledgeBase } from "@/lib/ai/knowledge";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import {
  AssistantUnavailableError,
  type AiProvider,
  type ProviderMessage,
} from "@/lib/ai/provider";
import {
  detectPromptInjection,
  INJECTION_REFUSAL_MESSAGE,
  redactPII,
  redactToolArgs,
  sanitizeLinks,
} from "@/lib/ai/safety";
import {
  executeAssistantTool,
  TOOL_SCHEMAS,
  type AssistantToolContext,
} from "@/lib/ai/tools";
import {
  extractBookingReference,
  extractEmailFromText,
  type AssistantLink,
  type AssistantPage,
} from "@/lib/validation/assistant";

export type AgentHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AgentContext = {
  page?: AssistantPage;
  listingSlug?: string | null;
  bookingReference?: string | null;
  email?: string | null;
  guestId?: string | null;
  now?: Date;
  fees?: { serviceFeePct: number; taxPct: number };
};

export type RecordedToolCall = {
  name: string;
  redactedArgs: unknown;
  found?: boolean;
};

export type RunAssistantTurnParams = {
  history: readonly AgentHistoryMessage[];
  userMessage: string;
  context?: AgentContext;
  provider: AiProvider;
  maxToolCalls?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  toolContext?: Omit<AssistantToolContext, "guestId" | "guestEmail" | "now">;
  onToken?: (text: string) => void;
  onTool?: (name: string) => void;
};

export type RunAssistantTurnResult = {
  text: string;
  links: AssistantLink[];
  sources: string[];
  toolCalls: RecordedToolCall[];
  needsEmailFor?: string;
};

const TOOL_LIMIT_FALLBACK =
  "I couldn't finish checking all the details in one go. Please check the listing or booking page, or ask a slightly more specific question.";

const EMPTY_REPLY_FALLBACK =
  "I don't have that information — please check your booking page or contact support.";

/**
 * Run a single bounded tool-calling assistant turn.
 *
 * - Short-circuits explicit prompt-injection attempts with zero tool calls.
 * - Caps executed tool calls at `maxToolCalls` (default 4).
 * - Only emits booking links after a verified `lookupBooking` match.
 * - Redacts tool arguments before recording them for persistence.
 */
export async function runAssistantTurn(
  params: RunAssistantTurnParams,
): Promise<RunAssistantTurnResult> {
  const maxToolCalls = Math.min(8, Math.max(0, params.maxToolCalls ?? 4));
  const now = params.context?.now ?? new Date();
  const contextRef = params.context?.bookingReference ?? null;
  const textRef = extractBookingReference(params.userMessage);
  const activeRef = textRef ?? contextRef;
  const suppliedEmail =
    params.context?.email ?? extractEmailFromText(params.userMessage) ?? null;

  // Deterministic blocklist for explicit prompt-injection / exfiltration attempts.
  if (detectPromptInjection(params.userMessage)) {
    params.onToken?.(INJECTION_REFUSAL_MESSAGE);
    return {
      text: INJECTION_REFUSAL_MESSAGE,
      links: [],
      sources: ["policy"],
      toolCalls: [],
    };
  }

  const knowledge = buildKnowledgeBase(params.context?.fees);
  const systemPrompt = buildSystemPrompt({
    todayIST: todayInIST(now),
    knowledge,
    page: params.context?.page,
    listingSlug: params.context?.listingSlug ?? null,
    bookingReference: activeRef,
    hasBookingEmail: Boolean(suppliedEmail),
    isSignedInOwner: Boolean(params.context?.guestId),
  });

  // Never send raw inline email back through persisted history; current message
  // goes to the model as-is for tool argument extraction.
  const messages: ProviderMessage[] = [
    { role: "system", content: systemPrompt },
    ...params.history.slice(-12).map((msg) => ({
      role: msg.role,
      content: redactPII(msg.content),
    })),
    { role: "user", content: params.userMessage },
  ];

  const toolCtx: AssistantToolContext = {
    ...params.toolContext,
    guestId: params.context?.guestId ?? null,
    guestEmail: suppliedEmail,
    now,
  };

  let executedTools = 0;
  let finalText = "";
  let streamedText = "";
  let needsEmailFor: string | undefined;
  const recordedToolCalls: RecordedToolCall[] = [];
  const collectedLinks: AssistantLink[] = [];
  const sourceSet = new Set<string>();

  const emitToken = (text: string) => {
    if (!text) return;
    streamedText += text;
    params.onToken?.(text);
  };

  const maxIterations = maxToolCalls + 2;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const remainingBudget = maxToolCalls - executedTools;
    const availableTools = remainingBudget > 0 ? TOOL_SCHEMAS : [];

    const result = await params.provider.chat(messages, availableTools, {
      maxOutputTokens: params.maxOutputTokens,
      timeoutMs: params.timeoutMs,
      signal: params.signal,
      onToken: emitToken,
    });

    if (result.toolCalls.length === 0) {
      finalText = result.content.trim();
      break;
    }

    // Budget already spent — stop executing tools and return a graceful reply.
    if (remainingBudget <= 0) {
      finalText = result.content.trim() || TOOL_LIMIT_FALLBACK;
      break;
    }

    messages.push({
      role: "assistant",
      content: result.content,
      toolCalls: result.toolCalls,
    });

    let hitLimit = false;
    for (const call of result.toolCalls) {
      if (executedTools >= maxToolCalls) {
        hitLimit = true;
        messages.push({
          role: "tool",
          toolName: call.name,
          toolCallId: call.id,
          content: JSON.stringify({
            error: "TOOL_LIMIT_REACHED",
            message: "No more tool calls allowed this turn. Answer with what you have.",
          }),
        });
        continue;
      }

      executedTools += 1;
      params.onTool?.(call.name);

      const outcome = await executeAssistantTool(call.name, call.arguments, toolCtx);
      recordedToolCalls.push({
        name: call.name,
        redactedArgs: redactToolArgs(call.arguments),
        found: outcome?.found,
      });

      if (!outcome) {
        messages.push({
          role: "tool",
          toolName: call.name,
          toolCallId: call.id,
          content: JSON.stringify({
            error: "UNKNOWN_TOOL",
            message: "That tool is not available.",
          }),
        });
        continue;
      }

      if (outcome.source) sourceSet.add(outcome.source);
      if (outcome.link) collectedLinks.push(outcome.link);
      if (outcome.needsEmailFor) needsEmailFor = outcome.needsEmailFor;

      messages.push({
        role: "tool",
        toolName: call.name,
        toolCallId: call.id,
        content: JSON.stringify(outcome.result),
      });
    }

    if (hitLimit) {
      // One final text-only pass with tools disabled to produce a graceful summary.
      try {
        const finalResult = await params.provider.chat(messages, [], {
          maxOutputTokens: params.maxOutputTokens,
          timeoutMs: params.timeoutMs,
          signal: params.signal,
          onToken: emitToken,
        });
        finalText = finalResult.content.trim() || TOOL_LIMIT_FALLBACK;
      } catch (error) {
        if (error instanceof AssistantUnavailableError) throw error;
        finalText = TOOL_LIMIT_FALLBACK;
      }
      break;
    }
  }

  if (!finalText) {
    finalText =
      executedTools >= maxToolCalls ? TOOL_LIMIT_FALLBACK : EMPTY_REPLY_FALLBACK;
  }
  // Always stream a final answer if the provider did not stream one (e.g. a
  // fallback after exhausting the tool budget or a whitespace-only reply).
  if (!streamedText.trim()) {
    params.onToken?.(finalText);
  }

  // Prioritize verified booking link when present.
  const prioritizedLinks = [...collectedLinks].sort((a, b) => {
    const aBooking = a.href.startsWith("/booking/") ? 0 : 1;
    const bBooking = b.href.startsWith("/booking/") ? 0 : 1;
    return aBooking - bBooking;
  });

  if (sourceSet.size === 0) sourceSet.add("faq");

  return {
    text: finalText,
    links: sanitizeLinks(prioritizedLinks, 2),
    sources: [...sourceSet],
    toolCalls: recordedToolCalls,
    ...(needsEmailFor ? { needsEmailFor } : {}),
  };
}
