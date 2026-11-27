import { type ChatGptAuthProfile, getChatGptAuthProfile } from "./chatgpt-auth.js";

const CHATGPT_TRANSCRIPTION_URL = "https://chatgpt.com/backend-api/transcribe";
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 60_000;

export type ChatGptTranscriptionRequest = {
  readonly audio: Blob;
  readonly signal?: AbortSignal;
};

export type ChatGptTranscriptionResult = { readonly text: string };

export type ChatGptTranscriptionErrorCode =
  | "invalid_audio"
  | "audio_too_large"
  | "auth_unavailable"
  | "upstream"
  | "invalid_response";

export class ChatGptTranscriptionError extends Error {
  constructor(
    readonly code: ChatGptTranscriptionErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ChatGptTranscriptionError";
  }
}

function audioFormat(type: string): { mime: string; extension: string } | undefined {
  const mime = (type.split(";", 1)[0] ?? "").trim().toLowerCase();
  switch (mime) {
    case "audio/wav":
    case "audio/x-wav":
    case "audio/wave":
    case "audio/vnd.wave":
      return { mime: "audio/wav", extension: "wav" };
    case "audio/mpeg":
    case "audio/mp3":
      return { mime: "audio/mpeg", extension: "mp3" };
    case "audio/mp4":
    case "audio/m4a":
    case "audio/x-m4a":
    case "video/mp4":
      return { mime: "audio/mp4", extension: "m4a" };
    case "audio/webm":
    case "video/webm":
      return { mime: "audio/webm", extension: "webm" };
    case "audio/ogg":
      return { mime: "audio/ogg", extension: "ogg" };
    default:
      return undefined;
  }
}

async function readTranscript(response: Response): Promise<ChatGptTranscriptionResult> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing transcription response body.");
  const decoder = new TextDecoder();
  let size = 0;
  let json = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error("Transcription response exceeds the byte limit.");
      }
      json += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  const result: unknown = JSON.parse(json + decoder.decode());
  if (
    !result ||
    typeof result !== "object" ||
    !("text" in result) ||
    typeof result.text !== "string"
  ) {
    throw new Error("Missing transcript text.");
  }
  return { text: result.text };
}

/** Transcribe one recorded clip with ChatGPT subscription credentials. */
export async function transcribeChatGptAudio({
  audio,
  signal,
}: ChatGptTranscriptionRequest): Promise<ChatGptTranscriptionResult> {
  signal?.throwIfAborted();
  const format = audioFormat(audio.type);
  if (!format || !audio.size) {
    throw new ChatGptTranscriptionError(
      "invalid_audio",
      "Provide a non-empty supported audio clip.",
    );
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    throw new ChatGptTranscriptionError(
      "audio_too_large",
      "Audio clips must be 12 MiB or smaller.",
    );
  }

  let profile: ChatGptAuthProfile;
  try {
    profile = await getChatGptAuthProfile();
  } catch {
    signal?.throwIfAborted();
    throw new ChatGptTranscriptionError(
      "auth_unavailable",
      "ChatGPT subscription credentials are unavailable.",
    );
  }

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  requestSignal.throwIfAborted();
  const body = new FormData();
  body.set("file", audio.slice(0, audio.size, format.mime), `audio.${format.extension}`);
  let response: Response;
  try {
    response = await fetch(CHATGPT_TRANSCRIPTION_URL, {
      method: "POST",
      redirect: "error",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${profile.access}`,
        "chatgpt-account-id": profile.accountId,
      },
      body,
      signal: requestSignal,
    });
  } catch {
    requestSignal.throwIfAborted();
    throw new ChatGptTranscriptionError("upstream", "Could not reach ChatGPT transcription.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new ChatGptTranscriptionError(
      "upstream",
      `ChatGPT transcription failed (HTTP ${response.status}).`,
      response.status,
    );
  }
  try {
    return await readTranscript(response);
  } catch {
    requestSignal.throwIfAborted();
    throw new ChatGptTranscriptionError(
      "invalid_response",
      "ChatGPT returned an invalid transcription response.",
    );
  }
}
