import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetRuntimeSingletonsForTesting } from "../src/utils/runtimeSingleton.js";
import {
  getMockStorageState,
  installMockStorageEnv,
  resetMockStorageState,
} from "./helpers/mock-storage.js";

let capturedRequest: any = null;
let finalResponseModelOverride: string | undefined;
let finalResponseServiceTierOverride: string | undefined;
let finalResponseOutput: unknown[] | undefined;
let emitDefaultStreamDeltas = true;
let inputTokenDetails: { cached_tokens?: number; cache_write_tokens?: number } | undefined;

vi.mock("@google-cloud/storage", async () => {
  return await import("./helpers/mock-storage.js");
});

vi.mock("../src/openai/calls.js", () => {
  const fakeStream = {
    async *[Symbol.asyncIterator]() {
      if (emitDefaultStreamDeltas) {
        yield { type: "response.output_text.delta", delta: "Hello" };
        yield { type: "response.reasoning_summary_text.delta", delta: "Thinking" };
      }
    },
    async finalResponse() {
      return {
        id: "resp_123",
        model: finalResponseModelOverride ?? capturedRequest?.model ?? "gpt-6-luna",
        status: "completed",
        service_tier: finalResponseServiceTierOverride ?? capturedRequest?.service_tier,
        ...(finalResponseOutput ? { output: finalResponseOutput } : {}),
        usage: {
          input_tokens: 10,
          input_tokens_details: inputTokenDetails,
          output_tokens: 6,
          output_tokens_details: { reasoning_tokens: 2 },
          total_tokens: 16,
        },
      };
    },
  };

  const fakeClient = {
    responses: {
      stream: (request: any) => {
        capturedRequest = request;
        return fakeStream;
      },
    },
  };

  return {
    DEFAULT_OPENAI_REASONING_EFFORT: "medium",
    runOpenAiCall: async (fn: (client: any) => Promise<any>) => fn(fakeClient),
  };
});

describe("streamText (OpenAI)", () => {
  beforeEach(() => {
    capturedRequest = null;
    finalResponseModelOverride = undefined;
    finalResponseServiceTierOverride = undefined;
    inputTokenDetails = undefined;
    finalResponseOutput = undefined;
    emitDefaultStreamDeltas = true;
    vi.resetModules();
    resetRuntimeSingletonsForTesting();
    resetMockStorageState();
    installMockStorageEnv();
  });
  afterEach(() => vi.useRealTimers());

  it("streams response + thought deltas and returns usage/cost", async () => {
    const { streamText } = await import("../src/llm.js");

    const call = streamText({ model: "gpt-6-luna", input: "hi" });

    const events: any[] = [];
    for await (const ev of call.events) {
      events.push(ev);
    }
    const result = await call.result;

    expect(result.provider).toBe("openai");
    expect(result.text).toBe("Hello");
    expect(result.thoughts).toBe("Thinking");
    expect(result.usage?.totalTokens).toBe(16);
    expect(result.costUsd).toBeGreaterThan(0);

    expect(events.some((e) => e.type === "delta" && e.channel === "response")).toBe(true);
    expect(events.some((e) => e.type === "delta" && e.channel === "thought")).toBe(true);
    expect(events.some((e) => e.type === "usage")).toBe(true);
  });

  it("prices reported Luna cache writes separately from ordinary input", async () => {
    inputTokenDetails = { cached_tokens: 2, cache_write_tokens: 3 };
    const { generateText } = await import("../src/llm.js");
    const result = await generateText({ model: "gpt-6-luna", input: "hi" });
    expect(result.usage?.cacheWriteTokens).toBe(3);
    expect(result.usage?.cachedTokens).toBe(2);
    expect(result.costUsd).toBeCloseTo(0.000003895, 10);
  });

  it("maps thinkingLevel=high to OpenAI high reasoning effort", async () => {
    const { streamText } = await import("../src/llm.js");

    const call = streamText({ model: "gpt-6-luna", input: "hi", thinkingLevel: "high" });
    for await (const _event of call.events) {
      // Drain stream.
    }
    await call.result;

    expect(capturedRequest?.reasoning?.effort).toBe("high");
  });

  it("maps thinkingLevel=xhigh to OpenAI xhigh reasoning effort", async () => {
    const { streamText } = await import("../src/llm.js");

    const call = streamText({ model: "gpt-6.2-sol", input: "hi", thinkingLevel: "xhigh" });
    for await (const _event of call.events) {
      // Drain stream.
    }
    await call.result;

    expect(capturedRequest?.reasoning?.effort).toBe("xhigh");
  });

  it("maps thinkingLevel=max to OpenAI max reasoning effort", async () => {
    const { streamText } = await import("../src/llm.js");

    const call = streamText({ model: "gpt-6.2-sol", input: "hi", thinkingLevel: "max" });
    for await (const _event of call.events) {
      // Drain stream.
    }
    await call.result;

    expect(capturedRequest?.reasoning?.effort).toBe("max");
  });

  it("maps thinkingLevel=ultra to OpenAI max reasoning effort", async () => {
    const { streamText } = await import("../src/llm.js");

    const call = streamText({ model: "gpt-6.2-sol", input: "hi", thinkingLevel: "ultra" });
    for await (const _event of call.events) {
      // Drain stream.
    }
    await call.result;

    expect(capturedRequest?.reasoning?.effort).toBe("max");
  });

  it.each([
    "gpt-6.2-sol",
    "gpt-6.2-astra",
    "gpt-6.1-terra",
    "gpt-6-luna",
  ] as const)("requests fast serving without changing %s", async (model) => {
    const { generateText } = await import("../src/llm.js");

    const result = await generateText({ model, speed: "fast", input: "hi" });

    expect(capturedRequest?.model).toBe(model);
    expect(capturedRequest?.service_tier).toBe("fast");
    expect(result.modelVersion).toBe(model);
    expect(result.requestedSpeed).toBe("fast");
    expect(result.effectiveSpeed).toBe("fast");
    expect(result.serviceTier).toBe("fast");
  });

  it.each([
    ["standard", "default", 0.00008],
    ["fast", "fast", 0.00016],
    ["ultrafast", "ultrafast", 0.00024],
  ] as const)("maps explicit %s speed independently of model identity", async (speed, serviceTier, expectedCost) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    const { generateText } = await import("../src/llm.js");
    const result = await generateText({
      model: "openai:api:gpt-6.2-sol",
      speed,
      input: "hi",
    });

    expect(capturedRequest?.model).toBe("gpt-6.2-sol");
    expect(capturedRequest?.service_tier).toBe(serviceTier);
    expect(result.model).toBe("gpt-6.2-sol");
    expect(result.modelVersion).toBe("gpt-6.2-sol");
    expect(result.requestedSpeed).toBe(speed);
    expect(result.effectiveSpeed).toBe(speed);
    expect(result.serviceTier).toBe(serviceTier);
    expect(result.costUsd).toBeCloseTo(expectedCost, 10);
  });

  it("records a provider downgrade and prices the actual standard tier", async () => {
    finalResponseServiceTierOverride = "default";
    const { streamText } = await import("../src/llm.js");
    const call = streamText({ model: "openai:api:gpt-6.2-sol", speed: "fast", input: "hi" });
    const events: any[] = [];
    for await (const event of call.events) events.push(event);
    const result = await call.result;

    expect(capturedRequest?.service_tier).toBe("fast");
    expect(result).toMatchObject({
      requestedSpeed: "fast",
      effectiveSpeed: "standard",
      serviceTier: "default",
    });
    expect(result.costUsd).toBeCloseTo(0.00008, 10);
    expect(events.find((event) => event.type === "usage")).toMatchObject({
      requestedSpeed: "fast",
      effectiveSpeed: "standard",
      serviceTier: "default",
    });
  });

  it("normalizes the provider's legacy priority tier metadata to fast speed", async () => {
    finalResponseServiceTierOverride = "priority";
    const { generateText } = await import("../src/llm.js");
    const result = await generateText({ model: "gpt-6.2-sol", speed: "fast", input: "hi" });
    expect(result).toMatchObject({ effectiveSpeed: "fast", serviceTier: "priority" });
    expect(result.costUsd).toBeCloseTo(0.00016, 10);
  });

  it.each([
    "gpt-6.1-sol-fast",
    "chatgpt-gpt-6.1-sol",
    "chatgpt-gpt-6.1-sol-fast",
  ])("rejects removed model alias %s", async (model) => {
    const { generateText } = await import("../src/llm.js");
    await expect(
      generateText({ provider: "openai", model, input: "hi" } as never),
    ).rejects.toThrow();
    expect(capturedRequest).toBeNull();
  });

  it("defaults the hosted image-generation tool to Sunburst and returns its image inline", async () => {
    const imageData = Buffer.from("hosted image bytes").toString("base64");
    emitDefaultStreamDeltas = false;
    finalResponseOutput = [
      {
        type: "image_generation_call",
        id: "ig_123",
        status: "completed",
        result: imageData,
      },
    ];
    const { generateText } = await import("../src/llm.js");

    const result = await generateText({
      model: "gpt-6-luna",
      input: "Generate a landscape illustration",
      tools: [
        {
          type: "image-generation",
          imageSize: "landscape",
          imageQuality: "xhigh",
          outputFormat: "webp",
          background: "opaque",
        },
      ],
    });

    expect(capturedRequest?.tools).toEqual([
      {
        type: "image_generation",
        model: "gpt-image-2.6-sunburst",
        size: "1536x1024",
        quality: "xhigh",
        output_format: "webp",
        background: "opaque",
      },
    ]);
    expect(result.text).toBe("");
    expect(result.content).toEqual({
      role: "assistant",
      parts: [{ type: "inlineData", data: imageData, mimeType: "image/webp" }],
    });
    expect(result.costUsd).toBeNull();
  });

  it("rejects hosted image compression unless the output is JPEG or WebP", async () => {
    const { generateText } = await import("../src/llm.js");

    await expect(
      generateText({
        model: "gpt-6-luna",
        input: "Generate an image",
        tools: [
          {
            type: "image-generation",
            model: "gpt-image-2.6-flare",
            outputFormat: "png",
            outputCompression: 80,
          },
        ],
      }),
    ).rejects.toThrow("outputCompression requires outputFormat to be jpeg or webp");
  });

  it("rejects the subscription-only image ID in a hosted image tool", async () => {
    const { generateText } = await import("../src/llm.js");

    await expect(
      generateText({
        model: "gpt-6-luna",
        input: "Generate an image",
        tools: [{ type: "image-generation", model: "gpt-image-2" } as never],
      }),
    ).rejects.toThrow("Unsupported hosted OpenAI image model: gpt-image-2");
    expect(capturedRequest).toBeNull();
  });

  it("rejects API image models as the text model before transport", async () => {
    const { generateText } = await import("../src/llm.js");

    await expect(
      generateText({ model: "gpt-image-2.6-sunburst", input: "Generate an image" } as never),
    ).rejects.toThrow("gpt-image-2.6-sunburst is an image generation model; use generateImages()");
    expect(capturedRequest).toBeNull();
  });

  it("prices explicit fast speed when OpenAI returns a concrete model version", async () => {
    finalResponseModelOverride = "gpt-6.2-sol-2026-11-19";
    const { generateText } = await import("../src/llm.js");

    const result = await generateText({
      model: "gpt-6.2-sol",
      speed: "fast",
      input: "hi",
    });

    expect(capturedRequest?.model).toBe("gpt-6.2-sol");
    expect(capturedRequest?.service_tier).toBe("fast");
    expect(result.modelVersion).toBe("gpt-6.2-sol-2026-11-19");
    expect(result.costUsd).toBeCloseTo(0.00016, 8);
  });

  it("maps the OpenAI shell tool to a hosted container environment", async () => {
    const { generateText } = await import("../src/llm.js");

    await generateText({
      model: "gpt-6.2-sol",
      input: "Use shell.",
      tools: [
        {
          type: "shell",
          environment: {
            type: "container-auto",
            memoryLimit: "1g",
            networkPolicy: { type: "disabled" },
          },
        },
      ],
    });

    expect(capturedRequest?.tools).toEqual([
      {
        type: "shell",
        environment: {
          type: "container_auto",
          memory_limit: "1g",
          network_policy: { type: "disabled" },
        },
      },
    ]);
  });

  it("maps mediaResolution=original to OpenAI image detail on gpt-6.2-sol", async () => {
    const { generateText } = await import("../src/llm.js");

    await generateText({
      model: "gpt-6.2-sol",
      mediaResolution: "original",
      input: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this image." },
            {
              type: "inlineData",
              mimeType: "image/png",
              data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=",
            },
          ],
        },
      ],
    });

    const imagePart = capturedRequest?.input?.[0]?.content?.find(
      (p: any) => p?.type === "input_image",
    );
    expect(imagePart?.detail).toBe("original");
  });

  it("maps inlineData application/pdf to input_file", async () => {
    const { generateText } = await import("../src/llm.js");

    const pdfB64 = Buffer.from("%PDF-1.4\\nhello").toString("base64");
    await generateText({
      model: "gpt-6-luna",
      input: [
        {
          role: "user",
          content: [
            { type: "text", text: "Summarize the PDF." },
            { type: "inlineData", mimeType: "application/pdf", data: pdfB64 },
          ],
        },
      ],
    });

    const input = capturedRequest?.input;
    expect(Array.isArray(input)).toBe(true);
    expect(input[0]?.role).toBe("user");
    expect(Array.isArray(input[0]?.content)).toBe(true);
    const filePart = input[0].content.find((p: any) => p?.type === "input_file");
    expect(filePart).toBeTruthy();
    expect(filePart.file_data).toBe(pdfB64);
    expect(filePart.filename).toBe("document.pdf");
  });

  it("uploads large prompt attachments and replaces file_data with signed file_url", async () => {
    const { generateText } = await import("../src/llm.js");

    const largePdfB64 = Buffer.alloc(16 * 1024 * 1024, 0x61).toString("base64");
    await generateText({
      model: "gpt-6-luna",
      input: [
        {
          role: "user",
          content: [
            { type: "text", text: "Summarize the PDF." },
            {
              type: "inlineData",
              mimeType: "application/pdf",
              filename: "report.pdf",
              data: largePdfB64,
            },
          ],
        },
      ],
    });

    const input = capturedRequest?.input;
    const filePart = input?.[0]?.content?.find((p: any) => p?.type === "input_file");
    expect(filePart?.file_url).toMatch(
      /^https:\/\/mock-gcs\.local\/llm-test-bucket\/canonical-files\/file_[a-f0-9]{64}\.pdf\?signed=1$/u,
    );
    expect(filePart?.file_data).toBeUndefined();
    expect(filePart?.file_id).toBeUndefined();
    expect(filePart?.filename).toBeUndefined();

    const mockStorage = getMockStorageState();
    expect(mockStorage.saveCalls).toHaveLength(1);
    expect(mockStorage.signedUrlCalls).toHaveLength(1);
    expect(mockStorage.saveCalls[0]?.objectName).toMatch(
      /^canonical-files\/file_[a-f0-9]{64}\.pdf$/u,
    );
  });

  it("writes upload logs and upload metrics for direct calls that offload prompt files", async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "llm-stream-openai-logs-"));
    try {
      const workspaceDir = path.join(tempRoot, "workspace");
      const { createAgentLoggingSession, runWithAgentLoggingSession } = await import(
        "../src/agentLogging.js"
      );
      const { generateText } = await import("../src/llm.js");
      const session = createAgentLoggingSession({
        workspaceDir,
        mirrorToConsole: false,
      });

      const largePdfB64 = Buffer.alloc(16 * 1024 * 1024, 0x61).toString("base64");
      await runWithAgentLoggingSession(session, async () => {
        await generateText({
          model: "gpt-6-luna",
          input: [
            {
              role: "user",
              content: [
                { type: "text", text: "Summarize the PDF." },
                {
                  type: "inlineData",
                  mimeType: "application/pdf",
                  filename: "report.pdf",
                  data: largePdfB64,
                },
              ],
            },
          ],
        });
      });
      await session.flush();

      const agentLog = await fs.readFile(path.join(workspaceDir, "agent.log"), "utf8");
      expect(agentLog).toContain("[upload]");
      expect(agentLog).toContain("source=prompt_inline_offload");
      expect(agentLog).toContain("backend=gcs");
      expect(agentLog).toContain('filename="report.pdf"');

      const logsRoot = path.join(workspaceDir, "llm_calls");
      const runDirs = await fs.readdir(logsRoot);
      const runDir = path.join(logsRoot, runDirs[0] ?? "");
      const modelDirs = await fs.readdir(runDir);
      const callDir = path.join(runDir, modelDirs[0] ?? "");
      const responseMetadata = JSON.parse(
        await fs.readFile(path.join(callDir, "response.metadata.json"), "utf8"),
      ) as {
        uploads?: {
          count?: number;
          totalBytes?: number;
          totalLatencyMs?: number;
        };
      };

      expect(responseMetadata.uploads?.count).toBe(1);
      expect(responseMetadata.uploads?.totalBytes).toBeGreaterThan(0);
      expect(responseMetadata.uploads?.totalLatencyMs).toBeGreaterThanOrEqual(0);
      expect(getMockStorageState().signedUrlCalls).toHaveLength(1);
    } finally {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});
