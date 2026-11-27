import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  getChatGptAuthProfile: vi.fn(async () => ({
    access: "subscription-access",
    refresh: "subscription-refresh",
    expires: Date.now() + 60_000,
    accountId: "subscription-account",
  })),
}));

vi.mock("ws", () => ({ default: mocks.connect }));
vi.mock("../src/openai/chatgpt-auth.js", () => ({
  getChatGptAuthProfile: mocks.getChatGptAuthProfile,
}));

import { startChatGptDictation } from "../src/openai/chatgpt-dictation.js";

class DictationSocket extends EventEmitter {
  bufferedAmount = 0;
  send = vi.fn<(message: string, callback: (error?: Error) => void) => void>((_message, callback) =>
    callback(),
  );
  terminate = vi.fn();

  receive(event: Record<string, unknown>) {
    this.emit("message", Buffer.from(JSON.stringify(event)));
  }

  sentMessages() {
    return this.send.mock.calls.map(([message]) => JSON.parse(message));
  }
}

describe("startChatGptDictation", () => {
  let socket: DictationSocket;

  beforeEach(() => {
    vi.clearAllMocks();
    socket = new DictationSocket();
    mocks.connect.mockReturnValue(socket);
  });

  it("streams audio and aggregates revisions until ChatGPT confirms finalization", async () => {
    const onTranscript = vi.fn<(text: string) => void>();
    const session = await startChatGptDictation({ sampleRate: 24_000, onTranscript });

    expect(mocks.connect).toHaveBeenCalledWith(
      "wss://chatgpt.com/backend-api/dictation/stream?dictation_surface=composer&client_type=desktop",
      ["chatgpt-dictation", "codex-desktop"],
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer subscription-access",
          "ChatGPT-Account-Id": "subscription-account",
        }),
      }),
    );
    socket.emit("open");
    expect(socket.sentMessages()).toEqual([
      expect.objectContaining({
        type: "session.start",
        dictation_session_id: expect.any(String),
        attempt_id: expect.any(String),
        config: expect.objectContaining({
          input_audio_format: "pcm16",
          sample_rate_hz: 24_000,
          num_channels: 1,
          provider_mode: "streaming_sse",
          transcript_delivery_mode: "segment",
        }),
      }),
    ]);

    socket.receive({ type: "session.started" });
    await session.ready;
    session.appendAudio(new Uint8Array([0x99, 0x01, 0x02, 0xbb]).subarray(1, 3));
    expect(socket.sentMessages().at(-1)).toEqual({ type: "audio.append", audio: "AQI=" });

    socket.receive({ type: "transcript.segment", utterance_id: "one", revision: 2, text: "Hello" });
    socket.receive({ type: "transcript.segment", utterance_id: "one", revision: 1, text: "Hel" });
    socket.receive({
      type: "transcript.segment",
      utterance_id: "two",
      revision: 1,
      text: " second",
    });
    socket.receive({ type: "transcript.final", utterance_id: "one", revision: 3, text: "Hello." });
    socket.receive({
      type: "transcript.segment",
      utterance_id: "one",
      revision: 4,
      text: "Ignore this",
    });
    expect(onTranscript.mock.calls).toEqual([["Hello"], ["Hello second"], ["Hello. second"]]);

    session.finish();
    session.finish();
    expect(socket.sentMessages().filter(({ type }) => type === "session.close")).toEqual([
      { type: "session.close" },
    ]);
    socket.receive({
      type: "transcript.final",
      utterance_id: "two",
      revision: 2,
      text: "Second sentence.",
    });
    expect(socket.terminate).not.toHaveBeenCalled();
    socket.receive({ type: "session.updated", session: { status: "closed" } });

    await expect(session.result).resolves.toEqual({ text: "Hello. Second sentence." });
    expect(socket.terminate).toHaveBeenCalledOnce();
  });

  it("cancels the socket and rejects pending promises when aborted during startup", async () => {
    const controller = new AbortController();
    const session = await startChatGptDictation({ sampleRate: 24_000, signal: controller.signal });

    controller.abort();

    await expect(session.ready).rejects.toMatchObject({ name: "AbortError" });
    await expect(session.result).rejects.toMatchObject({ name: "AbortError" });
    expect(socket.terminate).toHaveBeenCalledOnce();
  });

  it("rejects on an HTTP authorization failure and keeps the response body private", async () => {
    const session = await startChatGptDictation({ sampleRate: 24_000 });
    const response = { statusCode: 403, resume: vi.fn() };

    socket.emit("unexpected-response", {}, response);

    await expect(session.ready).rejects.toThrow("ChatGPT did not authorize dictation");
    await expect(session.result).rejects.toThrow("ChatGPT did not authorize dictation");
    expect(response.resume).toHaveBeenCalledOnce();
    expect(socket.terminate).toHaveBeenCalledOnce();
  });

  it("handles nonfatal and fatal session errors after recording starts", async () => {
    const session = await startChatGptDictation({ sampleRate: 24_000 });
    socket.receive({ type: "session.started" });
    await session.ready;

    socket.receive({ type: "session.error", fatal: false, error: { message: "upstream details" } });
    expect(socket.terminate).not.toHaveBeenCalled();
    socket.receive({ type: "session.error", fatal: true, error: { message: "upstream details" } });

    await expect(session.result).rejects.toThrow(
      "ChatGPT could not continue this dictation session.",
    );
    expect(socket.terminate).toHaveBeenCalledOnce();
  });
});
