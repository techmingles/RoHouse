import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssistantUnavailableError,
  createOllamaProvider,
  createOpenAICompatProvider,
  getAssistantConfig,
  isAssistantEnabled,
  type ProviderMessage,
} from "@/lib/ai/provider";

const ENV_KEYS = [
  "ASSISTANT_ENABLED",
  "LLM_PROVIDER",
  "OLLAMA_BASE_URL",
  "OLLAMA_MODEL",
  "OLLAMA_TIMEOUT_MS",
  "OPENAI_COMPAT_BASE_URL",
  "OPENAI_COMPAT_API_KEY",
  "OPENAI_COMPAT_MODEL",
  "ASSISTANT_MAX_TOOL_CALLS",
  "ASSISTANT_MAX_OUTPUT_TOKENS",
  "ASSISTANT_RATE_LIMIT_PER_10MIN",
  "ASSISTANT_MAX_CONCURRENT",
] as const;

let envSnapshot: Record<string, string | undefined> = {};

beforeEach(() => {
  envSnapshot = {};
  for (const key of ENV_KEYS) {
    envSnapshot[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = envSnapshot[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function chunkedResponse(raw: string, chunkSize = 7, status = 200): Response {
  const bytes = new TextEncoder().encode(raw);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        controller.enqueue(bytes.slice(offset, offset + chunkSize));
      }
      controller.close();
    },
  });
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

describe("getAssistantConfig", () => {
  it("returns local-Ollama defaults when env is unset", () => {
    expect(getAssistantConfig()).toEqual({
      enabled: true,
      provider: "ollama",
      ollamaBaseUrl: "http://localhost:11434",
      ollamaModel: "qwen2.5:7b-instruct",
      openaiBaseUrl: "",
      openaiApiKey: "",
      openaiModel: "llama-3.1-8b-instant",
      timeoutMs: 20000,
      maxToolCalls: 4,
      maxOutputTokens: 600,
      rateLimitPer10Min: 20,
      maxConcurrent: 2,
    });
    expect(isAssistantEnabled()).toBe(true);
  });

  it("parses overrides, strips trailing slashes, and clamps bounds", () => {
    process.env.ASSISTANT_ENABLED = "off";
    process.env.LLM_PROVIDER = "OpenAI-Compatible";
    process.env.OLLAMA_BASE_URL = "http://127.0.0.1:9999///";
    process.env.OLLAMA_MODEL = " mistral:7b ";
    process.env.OLLAMA_TIMEOUT_MS = "999999";
    process.env.OPENAI_COMPAT_BASE_URL = "https://api.example/v1/";
    process.env.OPENAI_COMPAT_API_KEY = " test-key ";
    process.env.OPENAI_COMPAT_MODEL = "llama-3.1-8b-instant";
    process.env.ASSISTANT_MAX_TOOL_CALLS = "99";
    process.env.ASSISTANT_MAX_OUTPUT_TOKENS = "0";
    process.env.ASSISTANT_RATE_LIMIT_PER_10MIN = "500";
    process.env.ASSISTANT_MAX_CONCURRENT = "abc";

    const config = getAssistantConfig();
    expect(config).toMatchObject({
      enabled: false,
      provider: "openai-compatible",
      ollamaBaseUrl: "http://127.0.0.1:9999",
      ollamaModel: "mistral:7b",
      timeoutMs: 120000,
      openaiBaseUrl: "https://api.example/v1",
      openaiApiKey: "test-key",
      openaiModel: "llama-3.1-8b-instant",
      maxToolCalls: 8,
      maxOutputTokens: 600,
      rateLimitPer10Min: 200,
      maxConcurrent: 2,
    });
    expect(isAssistantEnabled()).toBe(false);
  });

  it.each(["false", "0", "OFF", " off "])(
    "treats ASSISTANT_ENABLED=%j as disabled",
    (value) => {
      process.env.ASSISTANT_ENABLED = value;
      expect(getAssistantConfig().enabled).toBe(false);
    },
  );

  it.each(["true", "1", "on", "yes"])(
    "treats ASSISTANT_ENABLED=%j as enabled",
    (value) => {
      process.env.ASSISTANT_ENABLED = value;
      expect(getAssistantConfig().enabled).toBe(true);
    },
  );

  it("falls back to defaults for invalid numeric env values", () => {
    process.env.ASSISTANT_MAX_TOOL_CALLS = "-3";
    process.env.ASSISTANT_RATE_LIMIT_PER_10MIN = "not-a-number";
    process.env.ASSISTANT_MAX_CONCURRENT = "0";
    const config = getAssistantConfig();
    expect(config.maxToolCalls).toBe(4);
    expect(config.rateLimitPer10Min).toBe(20);
    expect(config.maxConcurrent).toBe(2);
  });
});

describe("createOllamaProvider", () => {
  const ollamaConfig = {
    ollamaBaseUrl: "http://ollama.test",
    ollamaModel: "qwen2.5:7b-instruct",
    timeoutMs: 5000,
    maxOutputTokens: 400,
    maxConcurrent: 2,
  };

  it("streams NDJSON content tokens and parses tool calls across chunks", async () => {
    const raw =
      [
        JSON.stringify({
          message: { role: "assistant", content: "Hello " },
          done: false,
        }),
        JSON.stringify({
          message: { role: "assistant", content: "there" },
          done: false,
        }),
        JSON.stringify({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [
              {
                id: "call_1",
                function: {
                  name: "lookupBooking",
                  arguments: '{"reference":"RH-7F3K9Q"}',
                },
              },
            ],
          },
          done: true,
          done_reason: "stop",
        }),
      ].join("\n") + "\n";

    const fetchMock = vi.fn(async () => chunkedResponse(raw, 11));
    vi.stubGlobal("fetch", fetchMock);

    const messages: ProviderMessage[] = [
      { role: "system", content: "Rules" },
      {
        role: "assistant",
        content: "",
        toolCalls: [
          { id: "prev", name: "getListing", arguments: { slug: "casa-bella" } },
        ],
      },
      { role: "tool", toolName: "getListing", toolCallId: "prev", content: "{}" },
      { role: "user", content: "Hi" },
    ];
    const tools = [
      {
        name: "lookupBooking",
        description: "Look up a booking",
        parameters: { type: "object", properties: { reference: { type: "string" } } },
      },
    ];

    const provider = createOllamaProvider(ollamaConfig);
    const tokens: string[] = [];
    const result = await provider.chat(messages, tools, {
      maxOutputTokens: 300,
      timeoutMs: 1234,
      onToken: (text) => tokens.push(text),
    });

    expect(tokens).toEqual(["Hello ", "there"]);
    expect(result).toEqual({
      content: "Hello there",
      toolCalls: [
        {
          id: "call_1",
          name: "lookupBooking",
          arguments: { reference: "RH-7F3K9Q" },
        },
      ],
      finishReason: "stop",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://ollama.test/api/chat");
    expect(init.method).toBe("POST");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.model).toBe("qwen2.5:7b-instruct");
    expect(body.stream).toBe(true);
    expect(body.options).toEqual({ num_predict: 300, temperature: 0.2 });
    expect(body.messages).toEqual([
      { role: "system", content: "Rules" },
      {
        role: "assistant",
        content: "",
        tool_calls: [
          { function: { name: "getListing", arguments: { slug: "casa-bella" } } },
        ],
      },
      { role: "tool", content: "{}", tool_name: "getListing" },
      { role: "user", content: "Hi" },
    ]);
    expect(body.tools).toEqual([
      {
        type: "function",
        function: {
          name: "lookupBooking",
          description: "Look up a booking",
          parameters: { type: "object", properties: { reference: { type: "string" } } },
        },
      },
    ]);
  });

  it("omits the tools payload when no tools are offered and accepts object arguments", async () => {
    const raw =
      JSON.stringify({
        message: {
          content: "",
          tool_calls: [
            {
              function: {
                name: "getListing",
                arguments: { slug: "casa-bella" },
              },
            },
          ],
        },
        done: true,
      }) + "\n";
    const fetchMock = vi.fn(async () => chunkedResponse(raw, 64));
    vi.stubGlobal("fetch", fetchMock);

    const provider = createOllamaProvider(ollamaConfig);
    const result = await provider.chat([{ role: "user", content: "Hi" }], []);

    expect(result.toolCalls).toEqual([
      { id: undefined, name: "getListing", arguments: { slug: "casa-bella" } },
    ]);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.tools).toBeUndefined();
    expect(body.options).toEqual({ num_predict: 400, temperature: 0.2 });
  });

  it("throws AssistantUnavailableError on HTTP errors and stream error lines", async () => {
    const provider = createOllamaProvider(ollamaConfig);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 500 })),
    );
    await expect(provider.chat([], [])).rejects.toMatchObject({
      name: "AssistantUnavailableError",
      code: "ASSISTANT_UNAVAILABLE",
      reason: "unreachable",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => chunkedResponse('{"error":"model not found"}\n', 64)),
    );
    await expect(provider.chat([], [])).rejects.toMatchObject({
      name: "AssistantUnavailableError",
      reason: "bad_response",
    });
  });

  it("times out long-running requests as AssistantUnavailableError(timeout)", async () => {
    const hangingFetch = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) return;
          if (signal.aborted) {
            reject(new Error("aborted"));
            return;
          }
          signal.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        }),
    );
    vi.stubGlobal("fetch", hangingFetch);

    const provider = createOllamaProvider({ ...ollamaConfig, timeoutMs: 15 });
    await expect(provider.chat([], [])).rejects.toMatchObject({
      name: "AssistantUnavailableError",
      reason: "timeout",
    });
  });

  it("enforces the global concurrency cap", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const raw = JSON.stringify({ message: { content: "ok" }, done: true }) + "\n";
    const fetchMock = vi.fn(async () => {
      await gate;
      return chunkedResponse(raw, 64);
    });
    vi.stubGlobal("fetch", fetchMock);

    const provider = createOllamaProvider({ ...ollamaConfig, maxConcurrent: 1 });
    const first = provider.chat([], []);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await expect(provider.chat([], [])).rejects.toMatchObject({
      name: "AssistantUnavailableError",
      reason: "busy",
    });

    release();
    await expect(first).resolves.toMatchObject({ content: "ok" });
  });

  it("checks reachability via /api/tags", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ models: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const provider = createOllamaProvider(ollamaConfig);

    await expect(provider.isReachable?.()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://ollama.test/api/tags",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 503 })),
    );
    await expect(provider.isReachable?.()).resolves.toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("ECONNREFUSED"))),
    );
    await expect(provider.isReachable?.()).resolves.toBe(false);
  });
});

describe("createOpenAICompatProvider", () => {
  const baseConfig = {
    openaiBaseUrl: "https://api.example/v1",
    openaiApiKey: "test-key",
    openaiModel: "llama-3.1-8b-instant",
    timeoutMs: 5000,
    maxOutputTokens: 400,
    maxConcurrent: 2,
  };

  it("reports unreachable and throws when the base URL is missing", async () => {
    const provider = createOpenAICompatProvider({ ...baseConfig, openaiBaseUrl: "" });
    await expect(provider.isReachable?.()).resolves.toBe(false);
    await expect(provider.chat([], [])).rejects.toBeInstanceOf(
      AssistantUnavailableError,
    );
    await expect(provider.chat([], [])).rejects.toMatchObject({
      reason: "unreachable",
    });
  });

  it("streams SSE deltas and assembles fragmented tool-call arguments", async () => {
    const raw = [
      'data: {"choices":[{"delta":{"content":"Checking "}}]}',
      "",
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"getListing","arguments":"{\\"slug\\":"}}]}}]}',
      "",
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"casa-bella\\"}"}}]}}]}',
      "",
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}',
      "",
      "data: [DONE]",
      "",
      "",
    ].join("\n");

    const fetchMock = vi.fn(async () => chunkedResponse(raw, 13));
    vi.stubGlobal("fetch", fetchMock);

    const messages: ProviderMessage[] = [
      { role: "system", content: "Rules" },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "prev", name: "getListing", arguments: { slug: "a" } }],
      },
      { role: "tool", toolName: "getListing", toolCallId: "prev", content: "{}" },
      { role: "user", content: "Find stays" },
    ];
    const tools = [
      {
        name: "getListing",
        description: "Get listing",
        parameters: { type: "object", properties: { slug: { type: "string" } } },
      },
    ];

    const provider = createOpenAICompatProvider(baseConfig);
    const tokens: string[] = [];
    const result = await provider.chat(messages, tools, {
      maxOutputTokens: 200,
      onToken: (text) => tokens.push(text),
    });

    expect(tokens).toEqual(["Checking "]);
    expect(result).toEqual({
      content: "Checking ",
      toolCalls: [
        {
          id: "call_1",
          name: "getListing",
          arguments: { slug: "casa-bella" },
        },
      ],
      finishReason: "tool_calls",
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example/v1/chat/completions");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer test-key",
    });

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "llama-3.1-8b-instant",
      stream: true,
      max_tokens: 200,
      temperature: 0.2,
      tool_choice: "auto",
    });
    expect(body.messages).toEqual([
      { role: "system", content: "Rules" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "prev",
            type: "function",
            function: { name: "getListing", arguments: '{"slug":"a"}' },
          },
        ],
      },
      { role: "tool", tool_call_id: "prev", content: "{}" },
      { role: "user", content: "Find stays" },
    ]);
    expect(body.tools).toEqual([
      {
        type: "function",
        function: {
          name: "getListing",
          description: "Get listing",
          parameters: { type: "object", properties: { slug: { type: "string" } } },
        },
      },
    ]);
  });

  it("does not double /chat/completions and omits tools when none are given", async () => {
    const raw = 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n';
    const fetchMock = vi.fn(async () => chunkedResponse(raw, 64));
    vi.stubGlobal("fetch", fetchMock);

    const provider = createOpenAICompatProvider({
      ...baseConfig,
      openaiApiKey: "",
      openaiBaseUrl: "https://api.example/v1/chat/completions",
    });
    const result = await provider.chat([{ role: "user", content: "Hi" }], []);

    expect(result.content).toBe("Hi");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example/v1/chat/completions");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });

  it("maps HTTP failures and SSE error payloads to AssistantUnavailableError", async () => {
    const provider = createOpenAICompatProvider(baseConfig);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("unauthorized", { status: 401 })),
    );
    await expect(provider.chat([], [])).rejects.toMatchObject({
      name: "AssistantUnavailableError",
      reason: "unreachable",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        chunkedResponse('data: {"error":{"message":"bad key"}}\n\n', 64),
      ),
    );
    await expect(provider.chat([], [])).rejects.toMatchObject({
      name: "AssistantUnavailableError",
      reason: "bad_response",
    });
  });

  it("reports reachability when configured", async () => {
    const provider = createOpenAICompatProvider(baseConfig);
    await expect(provider.isReachable?.()).resolves.toBe(true);
  });
});
