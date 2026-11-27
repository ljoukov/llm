import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getChatGptAuthProfile: vi.fn(async () => ({
    access: "subscription-access",
    refresh: "subscription-refresh",
    expires: Date.now() + 60_000,
    accountId: "subscription-account",
  })),
}));

vi.mock("../src/openai/chatgpt-auth.js", () => auth);

import { ChatGptTranscriptionError, transcribeChatGptAudio } from "../src/index.js";

const bytes = new Uint8Array([0x01, 0x02, 0x03]);
const wav = new Blob([bytes], { type: "audio/wav" });

describe("transcribeChatGptAudio", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    auth.getChatGptAuthProfile.mockClear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    ["audio/webm; codecs=opus", "audio/webm", "audio.webm"],
    ["video/mp4; codecs=mp4a.40.2", "audio/mp4", "audio.m4a"],
    ["audio/x-wav", "audio/wav", "audio.wav"],
    ["audio/mp3", "audio/mpeg", "audio.mp3"],
    ["audio/ogg; codecs=opus", "audio/ogg", "audio.ogg"],
  ])("sends only the multipart file for %s", async (type, mime, name) => {
    fetchMock.mockImplementationOnce(async (input, init) => {
      expect(input).toBe("https://chatgpt.com/backend-api/transcribe");
      expect(init?.method).toBe("POST");
      expect(init?.redirect).toBe("error");
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe("Bearer subscription-access");
      expect(headers.get("chatgpt-account-id")).toBe("subscription-account");
      expect(headers.has("content-type")).toBe(false);
      const body = init?.body;
      if (!(body instanceof FormData)) throw new Error("Expected multipart form data.");
      expect([...body.keys()]).toEqual(["file"]);
      const part = body.get("file");
      if (!(part instanceof File)) throw new Error("Expected an audio file.");
      expect(part.name).toBe(name);
      expect(part.type).toBe(mime);
      expect(new Uint8Array(await part.arrayBuffer())).toEqual(bytes);
      return Response.json({ text: "Dictation ✓", metadata: {} });
    });

    await expect(transcribeChatGptAudio({ audio: new Blob([bytes], { type }) })).resolves.toEqual({
      text: "Dictation ✓",
    });
    expect(auth.getChatGptAuthProfile).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [new Blob([], { type: "audio/wav" }), "invalid_audio"],
    [new Blob([bytes], { type: "image/png" }), "invalid_audio"],
    [new Blob([new Uint8Array(12 * 1024 * 1024 + 1)], { type: "audio/wav" }), "audio_too_large"],
  ])("rejects invalid recordings before resolving auth", async (audio, code) => {
    await expect(transcribeChatGptAudio({ audio })).rejects.toMatchObject({ code });
    expect(auth.getChatGptAuthProfile).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports failed auth without exposing internal error details or calling the paid API", async () => {
    vi.stubEnv("OPENAI_API_KEY", "paid-api-key");
    auth.getChatGptAuthProfile.mockRejectedValueOnce(new Error("internal token details"));

    await expect(transcribeChatGptAudio({ audio: wav })).rejects.toMatchObject({
      name: ChatGptTranscriptionError.name,
      code: "auth_unavailable",
      message: "ChatGPT subscription credentials are unavailable.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports only the upstream status on an HTTP failure", async () => {
    fetchMock.mockResolvedValueOnce(new Response("internal response body", { status: 429 }));

    await expect(transcribeChatGptAudio({ audio: wav })).rejects.toMatchObject({
      code: "upstream",
      status: 429,
      message: "ChatGPT transcription failed (HTTP 429).",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("accepts an empty transcript and rejects a malformed response", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ text: "" }));
    fetchMock.mockResolvedValueOnce(Response.json({ text: {} }));

    await expect(transcribeChatGptAudio({ audio: wav })).resolves.toEqual({ text: "" });
    await expect(transcribeChatGptAudio({ audio: wav })).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("caps a streamed response even without a content length", async () => {
    const cancel = vi.fn();
    fetchMock.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(32 * 1024));
            controller.enqueue(new Uint8Array(32 * 1024 + 1));
          },
          cancel,
        }),
      ),
    );

    await expect(transcribeChatGptAudio({ audio: wav })).rejects.toMatchObject({
      code: "invalid_response",
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("propagates caller cancellation through the subscription transport", async () => {
    const controller = new AbortController();
    const cancelled = new Error("Cancelled dictation");
    fetchMock.mockImplementationOnce(async (_input, init) => {
      controller.abort(cancelled);
      expect(init?.signal?.aborted).toBe(true);
      init?.signal?.throwIfAborted();
      throw new Error("Expected cancelled transport.");
    });

    await expect(transcribeChatGptAudio({ audio: wav, signal: controller.signal })).rejects.toBe(
      cancelled,
    );
  });
});
