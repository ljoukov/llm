import os from "node:os";
import { TextDecoder } from "node:util";

import { loadLocalEnv } from "../utils/env.js";
import { getRuntimeSingleton } from "../utils/runtimeSingleton.js";
import { createRetryingFetch } from "../utils/retryFetch.js";
import { getChatGptAuthProfile } from "./chatgpt-auth.js";
import type { ChatGptImageModelId } from "./models.js";
import {
  OPENAI_BETA_RESPONSES_WEBSOCKETS_V2,
  createAdaptiveResponsesStream,
  createResponsesWebSocketStream,
  mergeOpenAiBetaHeader,
  resolveResponsesWebSocketMode,
  toWebSocketUrl,
  type ResponsesStreamWithFinal,
  type ResponsesWebSocketMode,
} from "./responses-websocket.js";

const CHATGPT_CODEX_ENDPOINT = "https://chatgpt.com/backend-api/codex/responses";
const CHATGPT_CODEX_ENDPOINT_ENV = "CHATGPT_CODEX_ENDPOINT";
const CHATGPT_CODEX_IMAGES_ENDPOINT_ENV = "CHATGPT_CODEX_IMAGES_ENDPOINT";
const LLM_PROXY_URL_ENV = "LLM_PROXY_URL";
const LLM_PROXY_API_KEY_ENV = "LLM_PROXY_API_KEY";
const CHATGPT_RESPONSES_EXPERIMENTAL_HEADER = "responses=experimental";
// Codex model metadata is gated by client protocol version, independently of the
// library's release version. This version supports the fields used by this client.
const CHATGPT_CODEX_MODELS_CLIENT_VERSION = "0.166.0";

const chatGptCodexState = getRuntimeSingleton(Symbol.for("@ljoukov/llm.chatGptCodexState"), () => ({
  cachedResponsesWebSocketMode: null as ResponsesWebSocketMode | null,
  chatGptResponsesWebSocketDisabled: false,
  configuredProxy: null as ChatGptCodexProxyConfiguration | null,
}));

export type ChatGptCodexProxyConfiguration = {
  url: string;
  apiKey: string;
};

export type ChatGptInputTextPart = {
  type: "input_text";
  text: string;
};

export type ChatGptOutputTextPart = {
  type: "output_text";
  text: string;
};

export type ChatGptInputImagePart = {
  type: "input_image";
  image_url?: string | { url: string } | null;
  file_id?: string | null;
  detail?: "auto" | "low" | "high" | "original";
};

export type ChatGptInputFilePart = {
  type: "input_file";
  file_data?: string | null;
  file_id?: string | null;
  file_url?: string | null;
  filename?: string | null;
};

export type ChatGptInputMessagePart =
  | ChatGptInputTextPart
  | ChatGptOutputTextPart
  | ChatGptInputImagePart
  | ChatGptInputFilePart;

export type ChatGptInputMessage = {
  role: "user" | "assistant";
  content: string | ChatGptInputMessagePart[];
  type?: "message";
  status?: "completed";
};

export type ChatGptFunctionCall = {
  type: "function_call";
  id: string;
  call_id: string;
  name: string;
  arguments: string;
  status?: "completed";
};

export type ChatGptCustomToolCall = {
  type: "custom_tool_call";
  id: string;
  call_id: string;
  name: string;
  input: string;
  status?: "completed";
};

export type ChatGptFunctionCallOutput = {
  type: "function_call_output";
  call_id: string;
  output: string | ChatGptInputMessagePart[];
};

export type ChatGptCustomToolCallOutput = {
  type: "custom_tool_call_output";
  call_id: string;
  output: string | ChatGptInputMessagePart[];
};

export type ChatGptReasoningItem = {
  type: "reasoning";
  id: string;
  summary: { type: "summary_text"; text: string }[];
  encrypted_content?: string;
};

/** Opaque server state. Preserve every field unchanged when continuing a conversation. */
export type ChatGptCompactionItem = {
  type: "compaction" | "compaction_summary" | "context_compaction";
  id?: string;
  encrypted_content: string;
  [key: string]: unknown;
};

export type ChatGptInputItem =
  | ChatGptReasoningItem
  | ChatGptCompactionItem
  | ChatGptInputMessage
  | ChatGptFunctionCall
  | ChatGptCustomToolCall
  | ChatGptFunctionCallOutput
  | ChatGptCustomToolCallOutput;

export type ChatGptCodexRequest = {
  model: string;
  store: boolean;
  stream: boolean;
  service_tier?: string;
  instructions?: string;
  input: (ChatGptInputItem | { type: "compaction_trigger" })[];
  text?: { verbosity?: string; format?: unknown };
  include?: string[];
  prompt_cache_key?: string;
  tool_choice?: "auto" | "required" | "none";
  parallel_tool_calls?: boolean;
  temperature?: number;
  tools?: unknown[];
  reasoning?: { effort: string; summary?: string };
};

export type ChatGptCodexCompactionRequest = Pick<
  ChatGptCodexRequest,
  | "model"
  | "input"
  | "instructions"
  | "tools"
  | "parallel_tool_calls"
  | "reasoning"
  | "service_tier"
  | "prompt_cache_key"
  | "text"
>;

export type ChatGptCodexCompactionResponse = {
  /** The entire canonical next input window, including retained messages and opaque state. */
  readonly output: ChatGptInputItem[];
  readonly usage?: ChatGptCodexUsage;
};

export type ChatGptCodexStreamEvent = {
  type?: string;
  [key: string]: unknown;
};

export type ChatGptCodexImageRequest = {
  readonly prompt: string;
  readonly background?: "opaque" | "auto";
  readonly model: ChatGptImageModelId;
  readonly n?: number;
  readonly quality?: "low" | "medium" | "high" | "auto";
  readonly size?: string;
};

export type ChatGptCodexImageEditRequest = ChatGptCodexImageRequest & {
  readonly images: readonly { readonly image_url: string }[];
};

export type ChatGptCodexImageResponse = {
  readonly created?: number;
  readonly data: readonly { readonly b64_json: string }[];
  readonly background?: "opaque" | "auto";
  readonly output_format?: "png" | "jpeg" | "webp";
  readonly quality?: "low" | "medium" | "high" | "auto";
  readonly size?: string;
  readonly usage?: unknown;
};

export type ChatGptCodexUsage = {
  input_tokens?: number;
  input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
  output_tokens?: number;
  output_tokens_details?: { reasoning_tokens?: number };
  total_tokens?: number;
};

export type ChatGptCodexToolCall =
  | {
      kind: "function";
      id: string;
      callId: string;
      name: string;
      arguments: string;
    }
  | {
      kind: "custom";
      id: string;
      callId: string;
      name: string;
      input: string;
    };

export type ChatGptCodexWebSearchAction = {
  type: string;
  query?: string;
  queries?: string[];
  url?: string;
  pattern?: string;
  sources?: Array<{ url: string }>;
};

export type ChatGptCodexWebSearchCall = {
  id: string;
  status?: string;
  action?: ChatGptCodexWebSearchAction;
};

export type ChatGptCodexImageGenerationCall = {
  id: string;
  status?: string;
  revisedPrompt?: string;
  result: string;
};

function replayableCodexItem(item: Record<string, unknown>): ChatGptInputItem | undefined {
  if (isOpaqueCompactionItem(item)) {
    return item;
  }
  if (item.type === "reasoning" && typeof item.id === "string") {
    const summary = Array.isArray(item.summary)
      ? item.summary
          .filter(
            (part): part is { type: "summary_text"; text: string } =>
              part?.type === "summary_text" && typeof part.text === "string",
          )
          .map((part) => ({ type: "summary_text" as const, text: part.text }))
      : [];
    return {
      type: "reasoning",
      id: item.id,
      summary,
      ...(typeof item.encrypted_content === "string"
        ? { encrypted_content: item.encrypted_content }
        : {}),
    };
  }
  if (item.type === "message" && item.role === "assistant" && Array.isArray(item.content)) {
    return {
      type: "message",
      role: "assistant",
      content: item.content
        .filter((part) => part?.type === "output_text" && typeof part.text === "string")
        .map((part) => ({ type: "output_text" as const, text: part.text })),
      ...(typeof item.phase === "string" ? { phase: item.phase } : {}),
    } as ChatGptInputItem;
  }
  return undefined;
}

function isOpaqueCompactionItem(item: Record<string, unknown>): item is ChatGptCompactionItem {
  return (
    (item.type === "compaction" ||
      item.type === "compaction_summary" ||
      item.type === "context_compaction") &&
    typeof item.encrypted_content === "string" &&
    item.encrypted_content.length > 0
  );
}

export type ChatGptCodexCollectedResponse = {
  /** Replayable public messages and opaque reasoning state; excludes raw reasoning text. */
  replayItems?: ChatGptInputItem[];
  serviceTier?: string;
  text: string;
  reasoningText: string;
  reasoningSummaryText: string;
  toolCalls: ChatGptCodexToolCall[];
  webSearchCalls: ChatGptCodexWebSearchCall[];
  imageGenerationCalls: ChatGptCodexImageGenerationCall[];
  usage?: ChatGptCodexUsage;
  id?: string;
  model?: string;
  status?: string;
  blocked: boolean;
};

export type ChatGptCodexDelta = {
  textDelta?: string;
  thoughtDelta?: string;
};

type ChatGptCodexEndpointConfig =
  | {
      kind: "direct";
      url: string;
      access: string;
      accountId: string;
    }
  | {
      kind: "proxy";
      url: string;
      apiKey: string;
    };

export async function streamChatGptCodexResponse(options: {
  request: ChatGptCodexRequest;
  sessionId?: string;
  signal?: AbortSignal;
  betaFeatures?: readonly string[];
}): Promise<AsyncIterable<ChatGptCodexStreamEvent>> {
  const endpointConfig = await resolveChatGptCodexEndpointConfig();
  const mode = resolveChatGptResponsesWebSocketMode();

  const fallbackStreamFactory = (): ResponsesStreamWithFinal<
    ChatGptCodexStreamEvent,
    Record<string, unknown>
  > => {
    const streamPromise = streamChatGptCodexResponseSse({
      request: options.request,
      endpointConfig,
      sessionId: options.sessionId,
      signal: options.signal,
      betaFeatures: options.betaFeatures,
    });
    return {
      async *[Symbol.asyncIterator](): AsyncIterator<ChatGptCodexStreamEvent> {
        const stream = await streamPromise;
        for await (const event of stream) {
          yield event;
        }
      },
      async finalResponse(): Promise<Record<string, unknown>> {
        return {};
      },
      close(): void {
        // SSE stream lifecycle is managed by fetch/AbortSignal.
      },
    };
  };

  if (mode === "off" || chatGptCodexState.chatGptResponsesWebSocketDisabled) {
    return fallbackStreamFactory();
  }

  const websocketHeaders = buildChatGptCodexHeaders({
    endpointConfig,
    sessionId: options.sessionId,
    useWebSocket: true,
    betaFeatures: options.betaFeatures,
  });
  return createAdaptiveResponsesStream({
    mode,
    createWebSocketStream: async () =>
      await createResponsesWebSocketStream({
        url: toWebSocketUrl(endpointConfig.url),
        headers: websocketHeaders,
        request: options.request,
        signal: options.signal,
      }),
    createFallbackStream: fallbackStreamFactory,
    onWebSocketFallback: () => {
      chatGptCodexState.chatGptResponsesWebSocketDisabled = true;
    },
  });
}

export function configureChatGptCodexProxy(
  configuration: ChatGptCodexProxyConfiguration | null | undefined,
): void {
  chatGptCodexState.configuredProxy = configuration
    ? {
        url: normalizeChatGptCodexProxyUrl(configuration.url),
        apiKey: configuration.apiKey,
      }
    : null;
  chatGptCodexState.cachedResponsesWebSocketMode = null;
}

async function streamChatGptCodexResponseSse(options: {
  request: ChatGptCodexRequest;
  endpointConfig: ChatGptCodexEndpointConfig;
  sessionId?: string;
  signal?: AbortSignal;
  betaFeatures?: readonly string[];
}): Promise<AsyncIterable<ChatGptCodexStreamEvent>> {
  const headers = buildChatGptCodexHeaders({
    endpointConfig: options.endpointConfig,
    sessionId: options.sessionId,
    useWebSocket: false,
    betaFeatures: options.betaFeatures,
  });
  headers.Accept = "text/event-stream";
  headers["Content-Type"] = "application/json";

  const fetchResponse = options.betaFeatures?.includes("remote_compaction_v2")
    ? createRetryingFetch(fetch, { scope: "chatgpt-compaction-v2" })
    : fetch;
  const response = await fetchResponse(options.endpointConfig.url, {
    method: "POST",
    headers,
    body: JSON.stringify(options.request),
    signal: options.signal,
  });
  if (!response.ok) {
    const body = await response.text();
    throw Object.assign(new Error(`ChatGPT Codex request failed (${response.status}): ${body}`), {
      status: response.status,
    });
  }
  const body = response.body;
  if (!body) {
    throw new Error("ChatGPT Codex response body was empty.");
  }
  return parseEventStream(body);
}

function resolveChatGptResponsesWebSocketMode(): ResponsesWebSocketMode {
  if (chatGptCodexState.cachedResponsesWebSocketMode) {
    return chatGptCodexState.cachedResponsesWebSocketMode;
  }
  const explicitMode =
    process.env.CHATGPT_RESPONSES_WEBSOCKET_MODE ?? process.env.OPENAI_RESPONSES_WEBSOCKET_MODE;
  const defaultMode = resolveChatGptCodexProxyConfig() ? "off" : "auto";
  chatGptCodexState.cachedResponsesWebSocketMode = resolveResponsesWebSocketMode(
    explicitMode,
    defaultMode,
  );
  return chatGptCodexState.cachedResponsesWebSocketMode;
}

async function resolveChatGptCodexEndpointConfig(): Promise<ChatGptCodexEndpointConfig> {
  const proxy = resolveChatGptCodexProxyConfig();
  if (proxy) {
    return proxy;
  }

  const { access, accountId } = await getChatGptAuthProfile();
  return {
    kind: "direct",
    url: resolveChatGptCodexEndpoint(),
    access,
    accountId,
  };
}

function resolveChatGptCodexEndpoint(): string {
  loadLocalEnv();
  return process.env[CHATGPT_CODEX_ENDPOINT_ENV]?.trim() || CHATGPT_CODEX_ENDPOINT;
}

function replaceCodexEndpointResource(
  rawUrl: string,
  resource: "images/generations" | "images/edits" | "responses/compact" | "models",
): string {
  try {
    const url = new URL(rawUrl);
    const path = url.pathname.replace(/\/+$/u, "");
    if (/(?:\/responses|\/images\/(?:generations|edits))$/u.test(path)) {
      url.pathname = path.replace(
        /(?:\/responses|\/images\/(?:generations|edits))$/u,
        `/${resource}`,
      );
    } else {
      url.pathname = `${path}/${resource}`.replace(/\/{2,}/gu, "/");
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

function resolveChatGptCodexImagesEndpoint(
  endpointConfig: ChatGptCodexEndpointConfig,
  operation: "generations" | "edits",
): string {
  loadLocalEnv();
  const configuredDirectEndpoint = process.env[CHATGPT_CODEX_IMAGES_ENDPOINT_ENV]?.trim();
  const source =
    endpointConfig.kind === "direct"
      ? configuredDirectEndpoint || endpointConfig.url
      : endpointConfig.url;
  return replaceCodexEndpointResource(source, `images/${operation}`);
}

function resolveChatGptCodexProxyConfig(): Extract<
  ChatGptCodexEndpointConfig,
  { kind: "proxy" }
> | null {
  if (chatGptCodexState.configuredProxy) {
    return {
      kind: "proxy",
      url: chatGptCodexState.configuredProxy.url,
      apiKey: chatGptCodexState.configuredProxy.apiKey,
    };
  }

  loadLocalEnv();
  const rawUrl = process.env[LLM_PROXY_URL_ENV]?.trim();
  if (!rawUrl) {
    return null;
  }
  const apiKey = process.env[LLM_PROXY_API_KEY_ENV]?.trim();
  if (!apiKey) {
    throw new Error(`${LLM_PROXY_API_KEY_ENV} must be provided when ${LLM_PROXY_URL_ENV} is set.`);
  }
  return {
    kind: "proxy",
    url: normalizeChatGptCodexProxyUrl(rawUrl),
    apiKey,
  };
}

function normalizeChatGptCodexProxyUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    if (url.pathname === "" || url.pathname === "/") {
      url.pathname = "/api/codex/responses";
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

function buildChatGptCodexHeaders(options: {
  endpointConfig: ChatGptCodexEndpointConfig;
  sessionId?: string;
  useWebSocket: boolean;
  betaFeatures?: readonly string[];
}): Record<string, string> {
  const openAiBeta = options.useWebSocket
    ? mergeOpenAiBetaHeader(
        CHATGPT_RESPONSES_EXPERIMENTAL_HEADER,
        OPENAI_BETA_RESPONSES_WEBSOCKETS_V2,
      )
    : CHATGPT_RESPONSES_EXPERIMENTAL_HEADER;
  const headers: Record<string, string> = {
    "OpenAI-Beta": openAiBeta,
    originator: "codex_cli_rs",
    "User-Agent": buildUserAgent(),
  };
  if (options.betaFeatures?.length) {
    headers["x-codex-beta-features"] = options.betaFeatures.join(",");
  }
  if (options.endpointConfig.kind === "proxy") {
    headers.Authorization = `Bearer ${options.endpointConfig.apiKey}`;
    headers["x-llm-proxy-auth"] = options.endpointConfig.apiKey;
  } else {
    headers.Authorization = `Bearer ${options.endpointConfig.access}`;
    headers["chatgpt-account-id"] = options.endpointConfig.accountId;
  }
  if (options.sessionId) {
    headers.session_id = options.sessionId;
  }
  return headers;
}

export async function requestChatGptCodexImages(options: {
  readonly operation: "generations" | "edits";
  readonly request: ChatGptCodexImageRequest | ChatGptCodexImageEditRequest;
  readonly signal?: AbortSignal;
}): Promise<ChatGptCodexImageResponse> {
  const endpointConfig = await resolveChatGptCodexEndpointConfig();
  const headers = buildChatGptCodexHeaders({
    endpointConfig,
    useWebSocket: false,
  });
  delete headers["OpenAI-Beta"];
  headers.Accept = "application/json";
  headers["Content-Type"] = "application/json";

  const response = await fetch(
    resolveChatGptCodexImagesEndpoint(endpointConfig, options.operation),
    {
      method: "POST",
      headers,
      body: JSON.stringify(options.request),
      signal: options.signal,
    },
  );
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`ChatGPT Codex image request failed (${response.status}): ${body}`);
  }
  const payload = (await response.json()) as Partial<ChatGptCodexImageResponse>;
  if (!Array.isArray(payload.data)) {
    throw new Error("ChatGPT Codex image response did not include an image data array.");
  }
  const data = payload.data.filter(
    (item): item is { readonly b64_json: string } =>
      Boolean(item) && typeof item.b64_json === "string" && item.b64_json.length > 0,
  );
  return {
    ...payload,
    data,
  };
}

/** Calls server-side compaction; this does not ask a text model to write a summary. */
export async function requestChatGptCodexCompaction(options: {
  readonly sessionId?: string;
  readonly request: ChatGptCodexCompactionRequest;
  readonly signal?: AbortSignal;
  /** Responses V2 is the current Codex protocol; unary remains available for older deployments. */
  readonly transport?: "responses" | "unary";
}): Promise<ChatGptCodexCompactionResponse> {
  if (options.transport !== "unary") {
    const response = await collectChatGptCodexResponse({
      sessionId: options.sessionId,
      signal: options.signal,
      betaFeatures: ["remote_compaction_v2"],
      requireCompaction: true,
      request: {
        ...options.request,
        instructions: options.request.instructions ?? "You are a helpful assistant.",
        input: [...options.request.input, { type: "compaction_trigger" }],
        store: false,
        stream: true,
        include: ["reasoning.encrypted_content"],
      },
    });
    return {
      output: response.replayItems ?? [],
      ...(response.usage ? { usage: response.usage } : {}),
    };
  }
  const endpointConfig = await resolveChatGptCodexEndpointConfig();
  const headers = buildChatGptCodexHeaders({
    endpointConfig,
    sessionId: options.sessionId,
    useWebSocket: false,
  });
  if (options.sessionId) {
    headers["session-id"] = options.sessionId;
    headers["thread-id"] = options.sessionId;
  }
  headers.Accept = "application/json";
  headers["Content-Type"] = "application/json";

  // Build the unary request explicitly: response-only streaming/storage controls
  // must not leak here if the caller passes an ordinary request object.
  const request: ChatGptCodexCompactionRequest = {
    model: options.request.model,
    input: options.request.input,
    ...(options.request.instructions !== undefined
      ? { instructions: options.request.instructions }
      : {}),
    ...(options.request.tools !== undefined ? { tools: options.request.tools } : {}),
    ...(options.request.parallel_tool_calls !== undefined
      ? { parallel_tool_calls: options.request.parallel_tool_calls }
      : {}),
    ...(options.request.reasoning !== undefined ? { reasoning: options.request.reasoning } : {}),
    ...(options.request.service_tier !== undefined
      ? { service_tier: options.request.service_tier }
      : {}),
    ...(options.request.prompt_cache_key !== undefined
      ? { prompt_cache_key: options.request.prompt_cache_key }
      : {}),
    ...(options.request.text !== undefined ? { text: options.request.text } : {}),
  };
  const response = await createRetryingFetch(fetch, { scope: "chatgpt-compaction" })(
    replaceCodexEndpointResource(endpointConfig.url, "responses/compact"),
    {
      method: "POST",
      headers,
      body: JSON.stringify(request),
      signal: options.signal,
    },
  );
  if (!response.ok) {
    const body = await response.text();
    throw Object.assign(
      new Error(`ChatGPT Codex compaction request failed (${response.status}): ${body}`),
      { status: response.status },
    );
  }
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object" || !("output" in payload)) {
    throw new Error("ChatGPT Codex compaction response did not include an output array.");
  }
  const output = payload.output;
  if (
    !Array.isArray(output) ||
    output.length === 0 ||
    !output.every(
      (item) =>
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        (typeof item.type === "string" ||
          ["user", "assistant", "system", "developer"].includes(item.role)),
    ) ||
    !output.some((item) => isOpaqueCompactionItem(item))
  ) {
    throw new Error("ChatGPT Codex compaction response did not include a valid compacted window.");
  }
  // The returned window is canonical: do not filter, prune, or normalize its items.
  return payload as ChatGptCodexCompactionResponse;
}

/** Read subscription model metadata through the same authenticated route as inference. */
export async function fetchChatGptCodexModels(
  options: { readonly signal?: AbortSignal } = {},
): Promise<readonly unknown[]> {
  const endpointConfig = await resolveChatGptCodexEndpointConfig();
  const headers = buildChatGptCodexHeaders({ endpointConfig, useWebSocket: false });
  headers.Accept = "application/json";
  const url = new URL(replaceCodexEndpointResource(endpointConfig.url, "models"));
  url.searchParams.set("client_version", CHATGPT_CODEX_MODELS_CLIENT_VERSION);
  const timeout = AbortSignal.timeout(20_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await createRetryingFetch(fetch, { scope: "chatgpt-models" })(url.toString(), {
    method: "GET",
    headers,
    signal,
  });
  if (!response.ok) {
    throw Object.assign(
      new Error(
        `ChatGPT Codex model metadata request failed (${response.status}). The configured inference route must support GET /models; set compaction.contextWindowTokens or compaction.thresholdTokens explicitly if model metadata is unavailable.`,
      ),
      { status: response.status },
    );
  }
  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    !("models" in payload) ||
    !Array.isArray(payload.models)
  ) {
    throw new Error("ChatGPT Codex model metadata response did not include a models array.");
  }
  return payload.models;
}

export async function collectChatGptCodexResponse(options: {
  request: ChatGptCodexRequest;
  sessionId?: string;
  signal?: AbortSignal;
  onDelta?: (delta: ChatGptCodexDelta) => void;
  betaFeatures?: readonly string[];
  /** Validate server compaction before any caller replaces its current history. */
  requireCompaction?: boolean;
}): Promise<ChatGptCodexCollectedResponse> {
  let requestForAttempt = options.request;
  let retriedWithoutReasoningSummary = false;
  let retriedViaSseFallback = false;

  while (true) {
    let sawAnyDelta = false;
    try {
      const stream = await streamChatGptCodexResponse({
        ...options,
        request: requestForAttempt,
      });
      return await collectChatGptCodexStream({
        stream,
        requireCompaction: options.requireCompaction,
        onDelta: (delta) => {
          sawAnyDelta = true;
          options.onDelta?.(delta);
        },
      });
    } catch (error) {
      if (
        !sawAnyDelta &&
        !retriedViaSseFallback &&
        shouldRetryViaSseFallback(error) &&
        !chatGptCodexState.chatGptResponsesWebSocketDisabled
      ) {
        chatGptCodexState.chatGptResponsesWebSocketDisabled = true;
        retriedViaSseFallback = true;
        continue;
      }
      if (
        !retriedWithoutReasoningSummary &&
        shouldRetryWithoutReasoningSummary(requestForAttempt, error)
      ) {
        requestForAttempt = removeReasoningSummary(requestForAttempt);
        retriedWithoutReasoningSummary = true;
        continue;
      }
      throw error;
    }
  }
}

async function collectChatGptCodexStream(options: {
  stream: AsyncIterable<ChatGptCodexStreamEvent>;
  onDelta?: (delta: ChatGptCodexDelta) => void;
  requireCompaction?: boolean;
}): Promise<ChatGptCodexCollectedResponse> {
  const toolCalls = new Map<string, ChatGptCodexToolCall>();
  const toolCallOrder: string[] = [];
  const webSearchCalls = new Map<string, ChatGptCodexWebSearchCall>();
  const webSearchCallOrder: string[] = [];
  const imageGenerationCalls = new Map<string, ChatGptCodexImageGenerationCall>();
  const imageGenerationCallOrder: string[] = [];
  let text = "";
  const reasoningText = "";
  let reasoningSummaryText = "";
  const replayItems = new Map<string, ChatGptInputItem>();
  let usage: ChatGptCodexUsage | undefined;
  let responseId: string | undefined;
  let serviceTier: string | undefined;
  let model: string | undefined;
  let status: string | undefined;
  let blocked = false;
  let sawCompleted = false;
  let completedCompactionItems = 0;
  for await (const event of options.stream) {
    const type = typeof event.type === "string" ? event.type : undefined;
    if (type === "response.output_text.delta") {
      const delta = typeof event.delta === "string" ? event.delta : "";
      if (delta.length > 0) {
        text += delta;
        options.onDelta?.({ textDelta: delta });
      }
      continue;
    }
    if (type === "response.reasoning_summary_text.delta") {
      const delta = typeof event.delta === "string" ? event.delta : "";
      if (delta.length > 0) {
        reasoningSummaryText += delta;
        options.onDelta?.({ thoughtDelta: delta });
      }
      continue;
    }
    if (type === "response.reasoning_text.delta") {
      // Avoid collecting chain-of-thought; summaries are handled separately above.
      continue;
    }
    if (type === "response.refusal.delta") {
      blocked = true;
      continue;
    }
    if (type === "response.output_item.added" || type === "response.output_item.done") {
      const item = event.item as Record<string, unknown> | undefined;
      if (item) {
        if (type === "response.output_item.done") {
          if (isOpaqueCompactionItem(item)) completedCompactionItems += 1;
          const replay = replayableCodexItem(item);
          if (replay)
            replayItems.set(String(event.output_index ?? item.id ?? replayItems.size), replay);
        }
        if (item.type === "function_call") {
          const id = typeof item.id === "string" ? item.id : "";
          const callId = typeof item.call_id === "string" ? item.call_id : id;
          const name = typeof item.name === "string" ? item.name : "";
          const args = typeof item.arguments === "string" ? item.arguments : "";
          if (callId) {
            if (!toolCalls.has(callId)) {
              toolCallOrder.push(callId);
            }
            toolCalls.set(callId, { kind: "function", id, callId, name, arguments: args });
          }
        } else if (item.type === "custom_tool_call") {
          const id = typeof item.id === "string" ? item.id : "";
          const callId = typeof item.call_id === "string" ? item.call_id : id;
          const name = typeof item.name === "string" ? item.name : "";
          const input = typeof item.input === "string" ? item.input : "";
          if (callId) {
            if (!toolCalls.has(callId)) {
              toolCallOrder.push(callId);
            }
            toolCalls.set(callId, { kind: "custom", id, callId, name, input });
          }
        } else if (item.type === "web_search_call") {
          const id = typeof item.id === "string" ? item.id : "";
          if (id) {
            if (!webSearchCalls.has(id)) {
              webSearchCallOrder.push(id);
            }
            webSearchCalls.set(id, {
              id,
              status: typeof item.status === "string" ? item.status : undefined,
              action:
                item.action && typeof item.action === "object"
                  ? (item.action as ChatGptCodexWebSearchAction)
                  : undefined,
            });
          }
        } else if (item.type === "image_generation_call") {
          const id = typeof item.id === "string" ? item.id : "";
          const result = typeof item.result === "string" ? item.result : "";
          if (id && result) {
            if (!imageGenerationCalls.has(id)) {
              imageGenerationCallOrder.push(id);
            }
            imageGenerationCalls.set(id, {
              id,
              status: typeof item.status === "string" ? item.status : undefined,
              revisedPrompt:
                typeof item.revised_prompt === "string" ? item.revised_prompt : undefined,
              result,
            });
          }
        }
      }
      continue;
    }
    if (type === "response.completed") {
      sawCompleted = true;
      const response = event.response as Record<string, unknown> | undefined;
      if (response) {
        if (Array.isArray(response.output)) {
          replayItems.clear();
          for (const [index, item] of response.output.entries()) {
            if (item && typeof item === "object") {
              const replay = replayableCodexItem(item as Record<string, unknown>);
              if (replay) replayItems.set(String(index), replay);
            }
          }
        }
        usage = response.usage as ChatGptCodexUsage | undefined;
        responseId = typeof response.id === "string" ? response.id : responseId;
        model = typeof response.model === "string" ? response.model : undefined;
        serviceTier =
          typeof response.service_tier === "string" ? response.service_tier : serviceTier;
        status = typeof response.status === "string" ? response.status : undefined;
      }
      continue;
    }
    if (type === "response.failed") {
      const response = event.response as Record<string, unknown> | undefined;
      if (response) {
        usage = response.usage as ChatGptCodexUsage | undefined;
        responseId = typeof response.id === "string" ? response.id : responseId;
        model = typeof response.model === "string" ? response.model : undefined;
        serviceTier =
          typeof response.service_tier === "string" ? response.service_tier : serviceTier;
        status = typeof response.status === "string" ? response.status : undefined;
      }
      continue;
    }
    if (type === "response.in_progress") {
      const response = event.response as Record<string, unknown> | undefined;
      if (response) {
        usage = response.usage as ChatGptCodexUsage | undefined;
        responseId = typeof response.id === "string" ? response.id : responseId;
        model = typeof response.model === "string" ? response.model : undefined;
        serviceTier =
          typeof response.service_tier === "string" ? response.service_tier : serviceTier;
        status = typeof response.status === "string" ? response.status : undefined;
      }
    }
  }

  if (options.requireCompaction) {
    if (!sawCompleted) {
      throw new Error("ChatGPT Codex compaction stream closed before response.completed.");
    }
    const compactions = [...replayItems.values()].filter((item) =>
      isOpaqueCompactionItem(item as Record<string, unknown>),
    );
    if (compactions.length !== 1 || completedCompactionItems > 1) {
      throw new Error(
        `ChatGPT Codex compaction expected exactly one opaque compaction output item, got ${Math.max(compactions.length, completedCompactionItems)}.`,
      );
    }
  }

  if (!reasoningSummaryText)
    reasoningSummaryText = [...replayItems.values()]
      .filter((item): item is ChatGptReasoningItem => item.type === "reasoning")
      .flatMap((item) => item.summary.map((part) => part.text))
      .join("");
  if (!text)
    text = [...replayItems.values()]
      .filter((item): item is ChatGptInputMessage => item.type === "message")
      .flatMap((item) =>
        typeof item.content === "string"
          ? [item.content]
          : item.content
              .filter((part) => part.type === "output_text")
              .map((part) => (part as ChatGptOutputTextPart).text),
      )
      .join("");

  // Fallback: if we never received the summary delta, preserve reasoningText.
  if (!reasoningSummaryText && reasoningText) {
    reasoningSummaryText = reasoningText;
  }

  const orderedToolCalls = toolCallOrder
    .map((id) => toolCalls.get(id))
    .filter((call): call is ChatGptCodexToolCall => call !== undefined);
  const orderedWebSearchCalls = webSearchCallOrder
    .map((id) => webSearchCalls.get(id))
    .filter((call): call is ChatGptCodexWebSearchCall => call !== undefined);
  const orderedImageGenerationCalls = imageGenerationCallOrder
    .map((id) => imageGenerationCalls.get(id))
    .filter((call): call is ChatGptCodexImageGenerationCall => call !== undefined);

  return {
    ...(replayItems.size ? { replayItems: [...replayItems.values()] } : {}),
    text,
    reasoningText,
    reasoningSummaryText,
    toolCalls: orderedToolCalls,
    webSearchCalls: orderedWebSearchCalls,
    imageGenerationCalls: orderedImageGenerationCalls,
    usage,
    id: responseId,
    serviceTier,
    model,
    status,
    blocked,
  };
}

function shouldRetryWithoutReasoningSummary(request: ChatGptCodexRequest, error: unknown): boolean {
  if (!request.reasoning?.summary) {
    return false;
  }
  if (!(error instanceof Error)) {
    return false;
  }
  const message = error.message.toLowerCase();
  return message.includes("unsupported parameter") && message.includes("reasoning.summary");
}

function shouldRetryViaSseFallback(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  if (error.name === "AbortError") {
    return false;
  }
  const message = error.message.toLowerCase();
  return message.includes("responses websocket");
}

function removeReasoningSummary(request: ChatGptCodexRequest): ChatGptCodexRequest {
  const reasoning = request.reasoning;
  if (!reasoning?.summary) {
    return request;
  }
  return {
    ...request,
    reasoning: {
      effort: reasoning.effort,
    },
  };
}

function buildUserAgent(): string {
  const node = process.version;
  const platform = os.platform();
  const release = os.release();
  return `codex_cli_rs/0.0.0 @ljoukov/llm (node ${node}; ${platform} ${release})`;
}

async function* parseEventStream(
  stream: ReadableStream<Uint8Array>,
): AsyncIterable<ChatGptCodexStreamEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    let sepIndex = buffer.indexOf("\n\n");
    while (sepIndex !== -1) {
      const raw = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      const event = parseEventBlock(raw);
      if (event) {
        yield event;
      }
      sepIndex = buffer.indexOf("\n\n");
    }
  }
  if (buffer.trim().length > 0) {
    const event = parseEventBlock(buffer);
    if (event) {
      yield event;
    }
  }
}

function parseEventBlock(raw: string): ChatGptCodexStreamEvent | null {
  const lines = raw
    .split(/\r?\n/u)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  const dataLines = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trimStart());
  if (dataLines.length === 0) {
    return null;
  }
  const payload = dataLines.join("\n");
  if (payload === "[DONE]") {
    return null;
  }
  try {
    return JSON.parse(payload) as ChatGptCodexStreamEvent;
  } catch {
    return null;
  }
}
