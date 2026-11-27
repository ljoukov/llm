import WebSocket from "ws";

import { getChatGptAuthProfile } from "./chatgpt-auth.js";

const DICTATION_URL =
  "wss://chatgpt.com/backend-api/dictation/stream?dictation_surface=composer&client_type=desktop";
const SESSION_TIMEOUT_MS = 300_000;
const START_TIMEOUT_MS = 15_000;
const FINISH_TIMEOUT_MS = 20_000;
const MAX_BUFFERED_BYTES = 512 * 1024;

export interface ChatGptDictationOptions {
  sampleRate: number;
  onTranscript?: (text: string) => void;
  signal?: AbortSignal;
}

export interface ChatGptDictationSession {
  /** Resolves after the upstream session accepts audio. */
  readonly ready: Promise<void>;
  /** Resolves with the complete transcript or rejects on upstream failure or cancellation. */
  readonly result: Promise<{ text: string }>;
  appendAudio(pcm16: Uint8Array): void;
  finish(): void;
  close(): void;
}

type Segment = { text: string; revision: number; final: boolean };
type DictationEvent = {
  type?: unknown;
  utterance_id?: unknown;
  revision?: unknown;
  text?: unknown;
  session?: { status?: unknown };
  fatal?: unknown;
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((accept, decline) => {
    resolve = accept;
    reject = decline;
  });
  return { promise, resolve, reject };
}

export function isChatGptDictationSampleRate(sampleRate: number): boolean {
  return [16_000, 24_000, 32_000, 44_100, 48_000].includes(sampleRate);
}

/** Connects to the Codex desktop subscription dictation service using server-side ChatGPT auth. */
export async function startChatGptDictation(
  options: ChatGptDictationOptions,
): Promise<ChatGptDictationSession> {
  const { sampleRate, onTranscript, signal } = options;
  if (!isChatGptDictationSampleRate(sampleRate))
    throw new Error("Unsupported dictation sample rate.");
  signal?.throwIfAborted();
  const auth = await getChatGptAuthProfile().catch(() => {
    signal?.throwIfAborted();
    throw new Error("Dictation requires an available ChatGPT subscription login.");
  });
  signal?.throwIfAborted();

  const socket = new WebSocket(DICTATION_URL, ["chatgpt-dictation", "codex-desktop"], {
    headers: {
      Authorization: `Bearer ${auth.access}`,
      "ChatGPT-Account-Id": auth.accountId,
      "User-Agent": "codex-cli",
    },
    handshakeTimeout: START_TIMEOUT_MS,
    maxPayload: 128 * 1024,
    perMessageDeflate: false,
  });
  const ready = deferred<void>();
  const result = deferred<{ text: string }>();
  // A connection may fail before the caller begins observing either promise.
  void ready.promise.catch(() => {});
  void result.promise.catch(() => {});
  const segments = new Map<string, Segment>();
  let state: "starting" | "recording" | "finishing" | "closed" = "starting";
  let timeout = setTimeout(
    () => fail(new Error("The dictation connection timed out.")),
    START_TIMEOUT_MS,
  );

  function transcript() {
    return [...segments.values()]
      .map(({ text }) => text.trim())
      .filter(Boolean)
      .join(" ");
  }

  function cleanup() {
    state = "closed";
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
    socket.terminate();
  }

  function fail(error: Error) {
    if (state === "closed") return;
    ready.reject(error);
    result.reject(error);
    cleanup();
  }

  function abort() {
    fail(new DOMException("Dictation cancelled.", "AbortError"));
  }

  function send(event: Record<string, unknown>) {
    socket.send(JSON.stringify(event), (error) => {
      if (error) fail(new Error("The dictation connection could not send audio."));
    });
  }

  socket.on("error", () => fail(new Error("Could not connect to ChatGPT dictation.")));
  socket.on("close", () =>
    fail(new Error("The ChatGPT dictation connection closed before finishing.")),
  );
  socket.on("unexpected-response", (_request, response) => {
    response.resume();
    const { statusCode } = response;
    fail(
      new Error(
        statusCode === 401 || statusCode === 403
          ? "ChatGPT did not authorize dictation for this subscription."
          : `ChatGPT dictation could not connect (HTTP ${statusCode ?? "unknown"}).`,
      ),
    );
  });
  socket.on("open", () => {
    send({
      type: "session.start",
      dictation_session_id: crypto.randomUUID(),
      attempt_id: crypto.randomUUID(),
      config: {
        input_audio_format: "pcm16",
        sample_rate_hz: sampleRate,
        num_channels: 1,
        max_buffer_size_bytes: 4 * 1024 * 1024,
        max_utterance_duration_ms: 30_000,
        session_ttl_ms: SESSION_TIMEOUT_MS,
        provider_mode: "streaming_sse",
        transcript_delivery_mode: "segment",
        vad: {
          type: "server_vad",
          threshold: 0.5,
          prefix_padding_ms: 300,
          silence_duration_ms: 500,
        },
      },
    });
  });
  socket.on("message", (data) => {
    if (state === "closed") return;
    let event: DictationEvent | null;
    try {
      event = JSON.parse(data.toString()) as DictationEvent | null;
    } catch {
      fail(new Error("ChatGPT dictation returned an invalid message."));
      return;
    }
    if (!event || typeof event !== "object") return;
    switch (event.type) {
      case "session.started":
        if (state !== "starting") return;
        state = "recording";
        clearTimeout(timeout);
        timeout = setTimeout(
          () => fail(new Error("The dictation session timed out.")),
          SESSION_TIMEOUT_MS,
        );
        ready.resolve();
        break;
      case "transcript.segment":
      case "transcript.final": {
        const { utterance_id: id, revision, text } = event;
        if (
          typeof id !== "string" ||
          typeof revision !== "number" ||
          !Number.isSafeInteger(revision) ||
          typeof text !== "string"
        )
          return;
        const final = event.type === "transcript.final";
        const previous = segments.get(id);
        if (previous?.final || (!final && previous && previous.revision >= revision)) return;
        segments.set(id, { text, revision, final });
        try {
          onTranscript?.(transcript());
        } catch {
          fail(new Error("Could not deliver the dictation transcript."));
        }
        break;
      }
      case "session.updated":
        if (event.session?.status === "closed" && state === "finishing") {
          result.resolve({ text: transcript() });
          cleanup();
        }
        break;
      case "transcript.failed":
        fail(new Error("ChatGPT could not transcribe this recording."));
        break;
      case "session.error":
        if (event.fatal === true || state === "starting")
          fail(new Error("ChatGPT could not continue this dictation session."));
        break;
    }
  });
  signal?.addEventListener("abort", abort, { once: true });

  return {
    ready: ready.promise,
    result: result.promise,
    appendAudio(pcm16) {
      if (state !== "recording") throw new Error("Dictation is not ready for audio.");
      if (!pcm16.byteLength || pcm16.byteLength % 2 || pcm16.byteLength > 16 * 1024)
        throw new Error("Invalid dictation audio frame.");
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES)
        throw new Error("The dictation connection cannot keep up with the microphone.");
      send({
        type: "audio.append",
        audio: Buffer.from(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength).toString("base64"),
      });
    },
    finish() {
      if (state !== "recording") return;
      state = "finishing";
      clearTimeout(timeout);
      timeout = setTimeout(
        () => fail(new Error("ChatGPT dictation timed out while finishing.")),
        FINISH_TIMEOUT_MS,
      );
      send({ type: "session.close" });
    },
    close: abort,
  };
}
