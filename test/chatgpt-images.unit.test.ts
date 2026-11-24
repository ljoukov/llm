import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chatGptAuthMock = vi.hoisted(() => ({
  getChatGptAuthProfile: vi.fn(async () => ({
    access: "direct-access",
    refresh: "direct-refresh",
    expires: Date.now() + 60_000,
    accountId: "direct-account",
  })),
}));
const openAiImagesMock = vi.hoisted(() => ({
  generate: vi.fn(),
  edit: vi.fn(),
}));

vi.mock("../src/openai/chatgpt-auth.js", () => chatGptAuthMock);
vi.mock("../src/openai/calls.js", async () => {
  const actual = await vi.importActual("../src/openai/calls.js");
  return {
    ...actual,
    runOpenAiCall: async (
      call: (client: { images: typeof openAiImagesMock }) => Promise<unknown>,
    ) => await call({ images: openAiImagesMock }),
  };
});

import { createImageGenerationTool, estimateCallCostUsd, generateImages } from "../src/index.js";
import type { TelemetryEvent } from "../src/telemetry.js";
import {
  configureChatGptCodexProxy,
  requestChatGptCodexImages,
  type ChatGptCodexImageEditRequest,
  type ChatGptCodexImageRequest,
} from "../src/openai/chatgpt-codex.js";

const originalEnv = {
  imagesEndpoint: process.env.CHATGPT_CODEX_IMAGES_ENDPOINT,
  proxyUrl: process.env.LLM_PROXY_URL,
  proxyApiKey: process.env.LLM_PROXY_API_KEY,
};

const generatedBytes = Buffer.from("generated-image");
const generatedBase64 = generatedBytes.toString("base64");

function imageResponse(overrides: Record<string, unknown> = {}): Response {
  return Response.json({
    created: 1,
    data: [{ b64_json: generatedBase64 }],
    background: "auto",
    output_format: "png",
    quality: "low",
    size: "1024x1024",
    ...overrides,
  });
}

function parseRequestBody(init: RequestInit | undefined): unknown {
  expect(typeof init?.body).toBe("string");
  return JSON.parse(String(init?.body));
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

describe("ChatGPT Codex Images transport", () => {
  beforeEach(() => {
    process.env.CHATGPT_CODEX_IMAGES_ENDPOINT = "";
    process.env.LLM_PROXY_URL = "";
    process.env.LLM_PROXY_API_KEY = "";
    configureChatGptCodexProxy(null);
    chatGptAuthMock.getChatGptAuthProfile.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    configureChatGptCodexProxy(null);
    restoreEnv("CHATGPT_CODEX_IMAGES_ENDPOINT", originalEnv.imagesEndpoint);
    restoreEnv("LLM_PROXY_URL", originalEnv.proxyUrl);
    restoreEnv("LLM_PROXY_API_KEY", originalEnv.proxyApiKey);
  });

  const directCases: ReadonlyArray<{
    operation: "generations" | "edits";
    path: string;
    request: ChatGptCodexImageRequest | ChatGptCodexImageEditRequest;
  }> = [
    {
      operation: "generations",
      path: "generations",
      request: {
        prompt: "A blue square",
        background: "auto",
        model: "gpt-image-2",
        n: 2,
        quality: "low",
        size: "1024x1024",
      },
    },
    {
      operation: "edits",
      path: "edits",
      request: {
        images: [{ image_url: "data:image/png;base64,UkVGRVJFTkNF" }],
        prompt: "Turn the square green",
        background: "opaque",
        model: "gpt-image-2",
        n: 1,
        quality: "medium",
        size: "1536x1024",
      },
    },
  ];

  for (const testCase of directCases) {
    it(`posts direct ${testCase.operation} requests with ChatGPT auth`, async () => {
      const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
        expect(String(input)).toBe(`https://chatgpt.com/backend-api/codex/images/${testCase.path}`);
        expect(init?.method).toBe("POST");
        expect(parseRequestBody(init)).toEqual(testCase.request);

        const headers = new Headers(init?.headers);
        expect(headers.get("authorization")).toBe("Bearer direct-access");
        expect(headers.get("chatgpt-account-id")).toBe("direct-account");
        expect(headers.get("originator")).toBe("codex_cli_rs");
        expect(headers.get("accept")).toBe("application/json");
        expect(headers.get("content-type")).toBe("application/json");
        expect(headers.get("openai-beta")).toBeNull();
        expect(headers.get("x-llm-proxy-auth")).toBeNull();
        return imageResponse();
      });
      vi.stubGlobal("fetch", fetchMock);

      const response = await requestChatGptCodexImages({
        operation: testCase.operation,
        request: testCase.request,
      });

      expect(response.data).toEqual([{ b64_json: generatedBase64 }]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(chatGptAuthMock.getChatGptAuthProfile).toHaveBeenCalledTimes(1);
    });
  }

  it("derives the requested operation from the direct Images endpoint override", async () => {
    process.env.CHATGPT_CODEX_IMAGES_ENDPOINT =
      "https://images.example/backend-api/codex/images/generations?workspace=test";
    const fetchMock = vi.fn(async (input: unknown) => {
      expect(String(input)).toBe(
        "https://images.example/backend-api/codex/images/edits?workspace=test",
      );
      return imageResponse();
    });
    vi.stubGlobal("fetch", fetchMock);

    await requestChatGptCodexImages({
      operation: "edits",
      request: {
        prompt: "Edit",
        model: "gpt-image-2",
        images: [{ image_url: "data:image/png;base64,SU1BR0U=" }],
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("derives generation and edit endpoints from a runtime proxy without reading local auth", async () => {
    configureChatGptCodexProxy({
      url: "https://proxy.example/",
      apiKey: "proxy-key",
    });
    const requests: Array<{ url: string; body: unknown }> = [];
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe("Bearer proxy-key");
      expect(headers.get("x-llm-proxy-auth")).toBe("proxy-key");
      expect(headers.get("chatgpt-account-id")).toBeNull();
      expect(headers.get("accept")).toBe("application/json");
      expect(headers.get("openai-beta")).toBeNull();
      requests.push({ url: String(input), body: parseRequestBody(init) });
      return imageResponse();
    });
    vi.stubGlobal("fetch", fetchMock);

    const generationRequest: ChatGptCodexImageRequest = {
      prompt: "Generate",
      model: "gpt-image-2",
      size: "1024x1536",
    };
    const editRequest: ChatGptCodexImageEditRequest = {
      ...generationRequest,
      prompt: "Edit",
      images: [{ image_url: "data:image/jpeg;base64,SU1BR0U=" }],
    };
    await requestChatGptCodexImages({
      operation: "generations",
      request: generationRequest,
    });
    await requestChatGptCodexImages({ operation: "edits", request: editRequest });

    expect(requests).toEqual([
      {
        url: "https://proxy.example/api/codex/images/generations",
        body: generationRequest,
      },
      {
        url: "https://proxy.example/api/codex/images/edits",
        body: editRequest,
      },
    ]);
    expect(chatGptAuthMock.getChatGptAuthProfile).not.toHaveBeenCalled();
  });

  it("surfaces upstream failures and malformed image responses", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("quota exhausted", { status: 429 }))
      .mockResolvedValueOnce(Response.json({ created: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const request: ChatGptCodexImageRequest = {
      prompt: "A blue square",
      model: "gpt-image-2",
    };

    await expect(requestChatGptCodexImages({ operation: "generations", request })).rejects.toThrow(
      "ChatGPT Codex image request failed (429): quota exhausted",
    );
    await expect(requestChatGptCodexImages({ operation: "generations", request })).rejects.toThrow(
      "ChatGPT Codex image response did not include an image data array",
    );
  });
});

describe("ChatGPT subscription image wrappers", () => {
  beforeEach(() => {
    delete process.env.CHATGPT_CODEX_IMAGES_ENDPOINT;
    delete process.env.LLM_PROXY_URL;
    delete process.env.LLM_PROXY_API_KEY;
    configureChatGptCodexProxy(null);
    chatGptAuthMock.getChatGptAuthProfile.mockClear();
    openAiImagesMock.generate.mockReset();
    openAiImagesMock.edit.mockReset();
  });

  it("normalizes a qualified subscription image string to the same native request and telemetry route", async () => {
    const requests: Array<{ url: string; body: unknown }> = [];
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      requests.push({ url: String(input), body: parseRequestBody(init) });
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer direct-access");
      return imageResponse();
    });
    vi.stubGlobal("fetch", fetchMock);
    const events: TelemetryEvent[] = [];
    const shared = {
      stylePrompt: "Simple icon style.",
      imagePrompts: ["A blue square"],
      background: "opaque",
      telemetry: {
        sink: {
          emit: (event: TelemetryEvent) => {
            events.push(event);
          },
        },
      },
    } as const;

    const nativeImages = await generateImages({
      ...shared,
      provider: "openai",
      access: "subscription",
      model: "gpt-image-2",
    });
    const qualifiedImages = await generateImages({
      ...shared,
      model: "openai:subscription:gpt-image-2",
    });

    expect(qualifiedImages).toEqual(nativeImages);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    expect(requests[0]).toMatchObject({
      url: "https://chatgpt.com/backend-api/codex/images/generations",
      body: { model: "gpt-image-2", n: 1, size: "auto", quality: "auto", background: "opaque" },
    });
    expect(events).toHaveLength(4);
    for (const event of events) {
      expect(event).toMatchObject({
        provider: "openai",
        access: "subscription",
        model: "gpt-image-2",
      });
    }
    expect(chatGptAuthMock.getChatGptAuthProfile).toHaveBeenCalledTimes(2);
    expect(openAiImagesMock.generate).not.toHaveBeenCalled();
    expect(openAiImagesMock.edit).not.toHaveBeenCalled();
  });

  it.each([
    "gpt-image-2.6-sunburst",
    "gpt-image-2.6-flare",
  ] as const)("normalizes a qualified API image string for %s to the same native Image API request", async (model) => {
    openAiImagesMock.generate.mockResolvedValue({ data: [{ b64_json: generatedBase64 }] });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const shared = {
      stylePrompt: "Simple icon style.",
      imagePrompts: ["A blue square"],
      imageResolution: "1024x1024",
      imageQuality: "xhigh",
    } as const;

    const nativeImages = await generateImages({
      ...shared,
      provider: "openai",
      access: "api",
      model,
    });
    const qualifiedImages = await generateImages({ ...shared, model: `openai:api:${model}` });

    expect(qualifiedImages).toEqual(nativeImages);
    expect(openAiImagesMock.generate).toHaveBeenCalledTimes(2);
    expect(openAiImagesMock.generate.mock.calls[1]?.[0]).toEqual(
      openAiImagesMock.generate.mock.calls[0]?.[0],
    );
    expect(openAiImagesMock.generate.mock.calls[0]?.[0]).toMatchObject({
      model,
      n: 1,
      size: "1024x1024",
      quality: "xhigh",
    });
    expect(openAiImagesMock.edit).not.toHaveBeenCalled();
    expect(chatGptAuthMock.getChatGptAuthProfile).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { model: "gpt-image-2" },
    { provider: "openai", access: "api", model: "gpt-image-2" },
    { model: "openai:api:gpt-image-2" },
    { provider: "openai", access: "subscription", model: "gpt-image-2.6-flare" },
    { model: "openai:subscription:gpt-image-2.6-sunburst" },
  ] as const)("rejects an image model on the wrong route before provider calls for %j", async (selection) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      generateImages({ ...selection, stylePrompt: "", imagePrompts: ["A blue square"] } as never),
    ).rejects.toThrow(/model/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(chatGptAuthMock.getChatGptAuthProfile).not.toHaveBeenCalled();
    expect(openAiImagesMock.generate).not.toHaveBeenCalled();
    expect(openAiImagesMock.edit).not.toHaveBeenCalled();
  });

  it.each([
    { provider: "openai", access: "api", model: "gpt-image-2.6-sunburst" },
    { provider: "openai", access: "subscription", model: "gpt-image-2" },
    { model: "openai:api:gpt-image-2.6-flare" },
    { model: "openai:subscription:gpt-image-2" },
  ] as const)("rejects image speed controls before auth or provider calls for %j", async (selection) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const speed of ["standard", "fast", "ultrafast"] as const) {
      await expect(
        generateImages({
          ...selection,
          speed,
          stylePrompt: "",
          imagePrompts: ["A blue square"],
        } as never),
      ).rejects.toThrow("Unsupported speed");
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(chatGptAuthMock.getChatGptAuthProfile).not.toHaveBeenCalled();
    expect(openAiImagesMock.generate).not.toHaveBeenCalled();
    expect(openAiImagesMock.edit).not.toHaveBeenCalled();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    configureChatGptCodexProxy(null);
    restoreEnv("CHATGPT_CODEX_IMAGES_ENDPOINT", originalEnv.imagesEndpoint);
    restoreEnv("LLM_PROXY_URL", originalEnv.proxyUrl);
    restoreEnv("LLM_PROXY_API_KEY", originalEnv.proxyApiKey);
  });

  it("uses automatic service controls and the edit endpoint for style images", async () => {
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      expect(String(input)).toBe("https://chatgpt.com/backend-api/codex/images/edits");
      expect(parseRequestBody(init)).toEqual({
        images: [{ image_url: "data:image/jpeg;base64,cmVmZXJlbmNl" }],
        prompt: [
          "Follow the requested visual style.",
          "Style:",
          "Match the reference palette.",
          "Use the attached reference image or images for palette, lighting, mood, composition, and material feel.",
          "Image:",
          "A lighthouse at dusk",
        ].join("\n"),
        background: "opaque",
        model: "gpt-image-2",
        n: 1,
        quality: "auto",
        size: "auto",
      });
      return imageResponse({
        data: [{ b64_json: Buffer.from("first").toString("base64") }],
        size: "1024x1536",
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const images = await generateImages({
      provider: "openai",
      access: "subscription",
      model: "gpt-image-2",
      stylePrompt: "Match the reference palette.",
      styleImages: [{ mimeType: "image/jpeg", data: Buffer.from("reference") }],
      imagePrompts: ["A lighthouse at dusk"],
      background: "opaque",
    });

    expect(images.map((image) => image.data.toString())).toEqual(["first"]);
    expect(images.map((image) => image.mimeType)).toEqual(["image/png"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty successful image response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => imageResponse({ data: [] })),
    );

    await expect(
      generateImages({
        provider: "openai",
        access: "subscription",
        model: "gpt-image-2",
        stylePrompt: "",
        imagePrompts: ["A blue square"],
      }),
    ).rejects.toThrow("ChatGPT Codex image response contained no generated images");
  });

  it("reports aggregate API-equivalent cost and usage for successful image responses", async () => {
    const usage = {
      input_tokens: 120,
      input_tokens_details: { text_tokens: 100, image_tokens: 20, cached_tokens: 10 },
      output_tokens: 200,
      output_tokens_details: { image_tokens: 200 },
      total_tokens: 320,
    };
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      expect(parseRequestBody(init)).toMatchObject({ quality: "auto", size: "auto" });
      return imageResponse({ usage, quality: "high", size: "1536x1024" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const events: TelemetryEvent[] = [];

    const images = await generateImages({
      provider: "openai",
      access: "subscription",
      model: "gpt-image-2",
      stylePrompt: "",
      imagePrompts: ["A lighthouse", "A forest"],
      telemetry: {
        sink: {
          emit: (event) => {
            events.push(event);
          },
        },
      },
    });

    expect(images).toHaveLength(2);
    const completed = events.find((event) => event.type === "llm.call.completed");
    expect(completed).toMatchObject({
      success: true,
      imageCount: 2,
      attempts: 2,
      model: "gpt-image-2",
      usage: {
        promptTokens: 240,
        promptTextTokens: 200,
        promptImageTokens: 40,
        cachedTokens: 20,
        responseTokens: 400,
        responseImageTokens: 400,
        totalTokens: 640,
      },
    });
    if (completed?.type !== "llm.call.completed") throw new Error("Missing completed telemetry.");
    expect(completed.costUsd).toBeNull();
    expect(completed.costSource).toBe("subscription");
    const expectedPerResponse = estimateCallCostUsd({
      modelId: "gpt-image-2",
      tokens: {
        promptTokens: 120,
        promptTextTokens: 100,
        promptImageTokens: 20,
        cachedTokens: 10,
        responseTokens: 200,
        responseImageTokens: 200,
        totalTokens: 320,
      },
      responseImages: 1,
      imageSize: "1536x1024",
      imageQuality: "high",
    });
    const expectedWithoutUsage = estimateCallCostUsd({
      modelId: "gpt-image-2",
      tokens: undefined,
      responseImages: 1,
      imageSize: "1536x1024",
      imageQuality: "high",
    });
    if (expectedPerResponse === null || expectedWithoutUsage === null) {
      throw new Error("Missing known gpt-image-2 API-equivalent pricing.");
    }
    expect(completed.apiEquivalentCostUsd).toBeGreaterThan(0);
    expect(completed.apiEquivalentCostUsd).toBeCloseTo(2 * expectedPerResponse, 12);
    expect(completed.apiEquivalentCostUsd).not.toBeCloseTo(2 * expectedWithoutUsage, 12);
  });

  it.each([
    {
      name: "service quality and size",
      response: { quality: "high", size: "1536x1024" },
      quality: "high",
      size: "1536x1024",
    },
    {
      name: "automatic defaults when service controls are absent",
      response: { quality: undefined, size: undefined },
      quality: "auto",
      size: "auto",
    },
  ])("estimates missing usage using $name", async ({ response, quality, size }) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        imageResponse({
          ...response,
          data: [{ b64_json: generatedBase64 }, { b64_json: generatedBase64 }],
        }),
      ),
    );
    const events: TelemetryEvent[] = [];
    await generateImages({
      provider: "openai",
      access: "subscription",
      model: "gpt-image-2",
      stylePrompt: "",
      imagePrompts: ["A panorama"],
      telemetry: {
        sink: {
          emit: (event) => {
            events.push(event);
          },
        },
      },
    });
    const completed = events.find((event) => event.type === "llm.call.completed");
    expect(completed).toMatchObject({ success: true, imageCount: 2 });
    if (completed?.type !== "llm.call.completed") throw new Error("Missing completed telemetry.");
    expect(completed.costUsd).toBeNull();
    expect(completed.costSource).toBe("subscription");
    expect(completed.usage).toBeUndefined();
    expect(completed.apiEquivalentCostUsd).toBeGreaterThan(0);
    expect(completed.apiEquivalentCostUsd).toBe(
      estimateCallCostUsd({
        modelId: "gpt-image-2",
        tokens: undefined,
        responseImages: 2,
        imageQuality: quality,
        imageSize: size,
      }),
    );
  });

  it("retains cost for completed images if a later image request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(imageResponse({ quality: "high", size: "1024x1536" }))
        .mockResolvedValueOnce(new Response("quota exhausted", { status: 429 })),
    );
    const events: TelemetryEvent[] = [];
    await expect(
      generateImages({
        provider: "openai",
        access: "subscription",
        model: "gpt-image-2",
        stylePrompt: "",
        imagePrompts: ["A lighthouse", "A forest"],
        telemetry: {
          sink: {
            emit: (event) => {
              events.push(event);
            },
          },
        },
      }),
    ).rejects.toThrow("quota exhausted");
    const completed = events.find((event) => event.type === "llm.call.completed");
    expect(completed).toMatchObject({ success: false, imageCount: 1 });
    if (completed?.type !== "llm.call.completed") throw new Error("Missing completed telemetry.");
    expect(completed.costUsd).toBeNull();
    expect(completed.costSource).toBe("subscription");
    expect(completed.apiEquivalentCostUsd).toBeGreaterThan(0);
    expect(completed.apiEquivalentCostUsd).toBe(
      estimateCallCostUsd({
        modelId: "gpt-image-2",
        tokens: undefined,
        responseImages: 1,
        imageQuality: "high",
        imageSize: "1024x1536",
      }),
    );
  });

  it("rejects unsupported subscription controls instead of silently ignoring them", async () => {
    const unsupportedControls = [
      ["imageResolution", "1024x1024"],
      ["imageSize", "landscape"],
      ["imageQuality", "high"],
      ["outputFormat", "jpeg"],
      ["outputCompression", 80],
      ["moderation", "low"],
      ["action", "generate"],
      ["partialImages", 1],
      ["numImages", 2],
    ] as const;

    for (const [control, value] of unsupportedControls) {
      await expect(
        generateImages({
          provider: "openai",
          access: "subscription",
          model: "gpt-image-2",
          stylePrompt: "",
          imagePrompts: ["A wide 3:1 panorama"],
          [control]: value,
        } as never),
      ).rejects.toThrow(`does not support structured control "${control}"`);
    }
  });

  it("returns generated image content suitable for a runtime agent tool result", async () => {
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      expect(parseRequestBody(init)).toMatchObject({
        prompt: "A paper-cut forest under moonlight",
        model: "gpt-image-2",
        n: 1,
        quality: "auto",
        size: "auto",
      });
      return imageResponse({ size: "1536x1024" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const imageTool = createImageGenerationTool({
      provider: "openai",
      access: "subscription",
      model: "gpt-image-2",
    });

    const output = await imageTool.execute({
      prompt: "A paper-cut forest under moonlight",
    });

    expect(output).toEqual([
      {
        type: "input_image",
        image_url: `data:image/png;base64,${generatedBase64}`,
        filename: "generated-1.png",
        detail: "original",
      },
    ]);
  });
});
