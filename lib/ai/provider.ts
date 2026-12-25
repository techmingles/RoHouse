/**
 * LLM provider abstraction for "Ask RoHouse".
 *
 * Drivers:
 * - `ollama` (default): local Ollama HTTP `/api/chat` with streaming NDJSON + tools
 * - `openai-compatible`: Groq / Together / vLLM / LM Studio `/chat/completions` SSE
 *
 * Switching is env-only (`LLM_PROVIDER`). Includes per-call timeout via
 * AbortController and a global concurrent-request cap so a burst of traffic
 * can't overwhelm a local Ollama process.
 */

export type ProviderName = "ollama" | "openai-compatible";

export type ChatRole = "system" | "user" | "assistant" | "tool";

export type ProviderToolCall = {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
};

export type ProviderMessage = {
  role: ChatRole;
  content: string;
  toolCalls?: ProviderToolCall[];
  toolName?: string;
  toolCallId?: string;
};

export type ProviderToolSchema = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type ChatOptions = {
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onToken?: (text: string) => void;
};

export type ChatResult = {
  content: string;
  toolCalls: ProviderToolCall[];
  finishReason?: string;
};

export interface AiProvider {
  readonly name: ProviderName | "mock";
  chat(
    messages: readonly ProviderMessage[],
    tools: readonly ProviderToolSchema[],
    options?: ChatOptions,
  ): Promise<ChatResult>;
  isReachable?(timeoutMs?: number): Promise<boolean>;
}

export type AssistantConfig = {
  enabled: boolean;
  provider: ProviderName;
  ollamaBaseUrl: string;
  ollamaModel: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  timeoutMs: number;
  maxToolCalls: number;
  maxOutputTokens: number;
  rateLimitPer10Min: number;
  maxConcurrent: number;
};

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

/** Read assistant configuration dynamically from process.env. */
export function getAssistantConfig(): AssistantConfig {
  const enabledRaw = (process.env.ASSISTANT_ENABLED ?? "true").trim().toLowerCase();
  const enabled = enabledRaw !== "false" && enabledRaw !== "0" && enabledRaw !== "off";

  const providerRaw = (process.env.LLM_PROVIDER ?? "ollama").trim().toLowerCase();
  const provider: ProviderName =
    providerRaw === "openai-compatible" ? "openai-compatible" : "ollama";

  return {
    enabled,
    provider,
    ollamaBaseUrl: (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434")
      .trim()
      .replace(/\/+$/, ""),
    ollamaModel: (process.env.OLLAMA_MODEL ?? "qwen2.5:7b-instruct").trim(),
    openaiBaseUrl: (process.env.OPENAI_COMPAT_BASE_URL ?? "")
      .trim()
      .replace(/\/+$/, ""),
    openaiApiKey: (process.env.OPENAI_COMPAT_API_KEY ?? "").trim(),
    openaiModel: (process.env.OPENAI_COMPAT_MODEL ?? "llama-3.1-8b-instant").trim(),
    timeoutMs: parsePositiveInt(process.env.OLLAMA_TIMEOUT_MS, 20_000, 120_000),
    maxToolCalls: parsePositiveInt(process.env.ASSISTANT_MAX_TOOL_CALLS, 4, 8),
    maxOutputTokens: parsePositiveInt(
      process.env.ASSISTANT_MAX_OUTPUT_TOKENS,
      600,
      2048,
    ),
    rateLimitPer10Min: parsePositiveInt(
      process.env.ASSISTANT_RATE_LIMIT_PER_10MIN,
      20,
      200,
    ),
    maxConcurrent: parsePositiveInt(process.env.ASSISTANT_MAX_CONCURRENT, 2, 16),
  };
}

export function isAssistantEnabled(): boolean {
  return getAssistantConfig().enabled;
}

export class AssistantUnavailableError extends Error {
  readonly code = "ASSISTANT_UNAVAILABLE" as const;
  readonly reason: "disabled" | "unreachable" | "timeout" | "busy" | "bad_response";

  constructor(
    message: string,
    reason:
      "disabled" | "unreachable" | "timeout" | "busy" | "bad_response" = "unreachable",
  ) {
    super(message);
    this.name = "AssistantUnavailableError";
    this.reason = reason;
  }
}

// Global in-process concurrency counter for local model requests.
const globalForAi = globalThis as unknown as {
  rohouseAiActiveRequests?: number;
};

async function withConcurrencyLimit<T>(
  maxConcurrent: number,
  fn: () => Promise<T>,
): Promise<T> {
  const current = globalForAi.rohouseAiActiveRequests ?? 0;
  if (current >= maxConcurrent) {
    throw new AssistantUnavailableError(
      "The assistant is busy right now. Please try again in a moment.",
      "busy",
    );
  }
  globalForAi.rohouseAiActiveRequests = current + 1;
  try {
    return await fn();
  } finally {
    globalForAi.rohouseAiActiveRequests = Math.max(
      0,
      (globalForAi.rohouseAiActiveRequests ?? 1) - 1,
    );
  }
}

function createAbortSignal(
  timeoutMs: number,
  external?: AbortSignal,
): {
  signal: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let didTimeout = false;
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error("timeout"));
  }, timeoutMs);

  const onExternalAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      clearTimeout(timer);
      controller.abort(external.reason);
    } else {
      external.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      clearTimeout(timer);
      if (external) external.removeEventListener("abort", onExternalAbort);
    },
  };
}

function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

// ─────────────────────────────────────────────────────────────────────────────
// Ollama driver
// ─────────────────────────────────────────────────────────────────────────────

type OllamaToolCallChunk = {
  id?: string;
  function?: { name?: string; arguments?: unknown };
};

type OllamaStreamChunk = {
  message?: {
    role?: string;
    content?: string;
    tool_calls?: OllamaToolCallChunk[];
  };
  done?: boolean;
  done_reason?: string;
  error?: string;
};

function toOllamaMessages(messages: readonly ProviderMessage[]) {
  return messages.map((msg) => {
    const out: Record<string, unknown> = {
      role: msg.role,
      content: msg.content,
    };
    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      out.tool_calls = msg.toolCalls.map((call) => ({
        function: { name: call.name, arguments: call.arguments },
      }));
    }
    if (msg.role === "tool" && msg.toolName) {
      out.tool_name = msg.toolName;
    }
    return out;
  });
}

export function createOllamaProvider(
  config: Pick<
    AssistantConfig,
    "ollamaBaseUrl" | "ollamaModel" | "timeoutMs" | "maxOutputTokens" | "maxConcurrent"
  >,
): AiProvider {
  return {
    name: "ollama",
    async isReachable(timeoutMs = 1500): Promise<boolean> {
      const abort = createAbortSignal(timeoutMs);
      try {
        const res = await fetch(`${config.ollamaBaseUrl}/api/tags`, {
          method: "GET",
          signal: abort.signal,
          cache: "no-store",
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        abort.cleanup();
      }
    },
    async chat(messages, tools, options = {}): Promise<ChatResult> {
      const timeoutMs = options.timeoutMs ?? config.timeoutMs;
      const maxTokens = options.maxOutputTokens ?? config.maxOutputTokens;

      return withConcurrencyLimit(config.maxConcurrent, async () => {
        const abort = createAbortSignal(timeoutMs, options.signal);
        try {
          const body: Record<string, unknown> = {
            model: config.ollamaModel,
            messages: toOllamaMessages(messages),
            stream: true,
            options: {
              num_predict: maxTokens,
              temperature: 0.2,
            },
          };
          if (tools.length > 0) {
            body.tools = tools.map((tool) => ({
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              },
            }));
          }

          const res = await fetch(`${config.ollamaBaseUrl}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: abort.signal,
            cache: "no-store",
          });

          if (!res.ok || !res.body) {
            throw new AssistantUnavailableError(
              "The assistant is temporarily unavailable.",
              res.ok ? "bad_response" : "unreachable",
            );
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let content = "";
          let finishReason: string | undefined;
          const toolCalls: ProviderToolCall[] = [];

          const handleLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            let chunk: OllamaStreamChunk;
            try {
              chunk = JSON.parse(trimmed) as OllamaStreamChunk;
            } catch {
              return;
            }
            if (chunk.error) {
              throw new AssistantUnavailableError(
                "The assistant ran into a problem. Please try again.",
                "bad_response",
              );
            }
            const piece = chunk.message?.content;
            if (typeof piece === "string" && piece.length > 0) {
              content += piece;
              options.onToken?.(piece);
            }
            const calls = chunk.message?.tool_calls;
            if (Array.isArray(calls)) {
              for (const call of calls) {
                const name = call.function?.name;
                if (typeof name === "string" && name.trim()) {
                  toolCalls.push({
                    id: call.id,
                    name: name.trim(),
                    arguments: parseToolArguments(call.function?.arguments),
                  });
                }
              }
            }
            if (chunk.done_reason) finishReason = chunk.done_reason;
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";
            for (const line of lines) handleLine(line);
          }
          buffer += decoder.decode();
          if (buffer.trim()) handleLine(buffer);

          return { content, toolCalls, finishReason };
        } catch (error) {
          if (error instanceof AssistantUnavailableError) throw error;
          if (abort.timedOut()) {
            throw new AssistantUnavailableError(
              "The assistant took too long to respond. Please try again.",
              "timeout",
            );
          }
          throw new AssistantUnavailableError(
            "The assistant is currently unavailable.",
            "unreachable",
          );
        } finally {
          abort.cleanup();
        }
      });
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenAI-compatible driver (Groq, Together, vLLM, LM Studio, etc.)
// ─────────────────────────────────────────────────────────────────────────────

type OpenAiDeltaToolCall = {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
};

type OpenAiStreamChunk = {
  choices?: Array<{
    delta?: {
      content?: string | null;
      tool_calls?: OpenAiDeltaToolCall[];
    };
    finish_reason?: string | null;
  }>;
  error?: { message?: string };
};

function toOpenAiMessages(messages: readonly ProviderMessage[]) {
  return messages.map((msg) => {
    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      return {
        role: "assistant",
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((call, idx) => ({
          id: call.id ?? `call_${idx + 1}`,
          type: "function",
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments ?? {}),
          },
        })),
      };
    }
    if (msg.role === "tool") {
      return {
        role: "tool",
        tool_call_id: msg.toolCallId ?? "call_1",
        content: msg.content,
      };
    }
    return { role: msg.role, content: msg.content };
  });
}

function openAiCompletionsUrl(baseUrl: string): string {
  if (baseUrl.endsWith("/chat/completions")) return baseUrl;
  return `${baseUrl}/chat/completions`;
}

export function createOpenAICompatProvider(
  config: Pick<
    AssistantConfig,
    | "openaiBaseUrl"
    | "openaiApiKey"
    | "openaiModel"
    | "timeoutMs"
    | "maxOutputTokens"
    | "maxConcurrent"
  >,
): AiProvider {
  return {
    name: "openai-compatible",
    async isReachable(): Promise<boolean> {
      return Boolean(config.openaiBaseUrl && config.openaiModel);
    },
    async chat(messages, tools, options = {}): Promise<ChatResult> {
      if (!config.openaiBaseUrl) {
        throw new AssistantUnavailableError(
          "The assistant provider is not configured.",
          "unreachable",
        );
      }

      const timeoutMs = options.timeoutMs ?? config.timeoutMs;
      const maxTokens = options.maxOutputTokens ?? config.maxOutputTokens;

      return withConcurrencyLimit(config.maxConcurrent, async () => {
        const abort = createAbortSignal(timeoutMs, options.signal);
        try {
          const body: Record<string, unknown> = {
            model: config.openaiModel,
            messages: toOpenAiMessages(messages),
            stream: true,
            max_tokens: maxTokens,
            temperature: 0.2,
          };
          if (tools.length > 0) {
            body.tools = tools.map((tool) => ({
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              },
            }));
            body.tool_choice = "auto";
          }

          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (config.openaiApiKey) {
            headers.Authorization = `Bearer ${config.openaiApiKey}`;
          }

          const res = await fetch(openAiCompletionsUrl(config.openaiBaseUrl), {
            method: "POST",
            headers,
            body: JSON.stringify(body),
            signal: abort.signal,
            cache: "no-store",
          });

          if (!res.ok || !res.body) {
            throw new AssistantUnavailableError(
              "The assistant is temporarily unavailable.",
              res.ok ? "bad_response" : "unreachable",
            );
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let content = "";
          let finishReason: string | undefined;
          const partialCalls = new Map<
            number,
            { id?: string; name: string; argsText: string }
          >();

          const handleEventLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) return;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") return;
            let chunk: OpenAiStreamChunk;
            try {
              chunk = JSON.parse(payload) as OpenAiStreamChunk;
            } catch {
              return;
            }
            if (chunk.error) {
              throw new AssistantUnavailableError(
                "The assistant ran into a problem. Please try again.",
                "bad_response",
              );
            }
            const choice = chunk.choices?.[0];
            if (!choice) return;
            const text = choice.delta?.content;
            if (typeof text === "string" && text.length > 0) {
              content += text;
              options.onToken?.(text);
            }
            if (Array.isArray(choice.delta?.tool_calls)) {
              for (const call of choice.delta.tool_calls) {
                const index = call.index ?? 0;
                const entry = partialCalls.get(index) ?? { name: "", argsText: "" };
                if (call.id) entry.id = call.id;
                if (call.function?.name) entry.name += call.function.name;
                if (call.function?.arguments) entry.argsText += call.function.arguments;
                partialCalls.set(index, entry);
              }
            }
            if (choice.finish_reason) finishReason = choice.finish_reason;
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";
            for (const line of lines) handleEventLine(line);
          }
          buffer += decoder.decode();
          if (buffer.trim()) handleEventLine(buffer);

          const toolCalls: ProviderToolCall[] = [...partialCalls.entries()]
            .sort(([a], [b]) => a - b)
            .map(([, entry]) => ({
              id: entry.id,
              name: entry.name.trim(),
              arguments: parseToolArguments(entry.argsText),
            }))
            .filter((call) => call.name.length > 0);

          return { content, toolCalls, finishReason };
        } catch (error) {
          if (error instanceof AssistantUnavailableError) throw error;
          if (abort.timedOut()) {
            throw new AssistantUnavailableError(
              "The assistant took too long to respond. Please try again.",
              "timeout",
            );
          }
          throw new AssistantUnavailableError(
            "The assistant is currently unavailable.",
            "unreachable",
          );
        } finally {
          abort.cleanup();
        }
      });
    },
  };
}

/** Return the active LLM provider selected by environment variables. */
export function getAiProvider(
  config: AssistantConfig = getAssistantConfig(),
): AiProvider {
  if (config.provider === "openai-compatible") {
    return createOpenAICompatProvider(config);
  }
  return createOllamaProvider(config);
}
