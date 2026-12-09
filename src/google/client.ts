import { GoogleGenAI, type GoogleGenAIOptions } from "@google/genai";

import { loadLocalEnv } from "../utils/env.js";
import { getRuntimeSingleton } from "../utils/runtimeSingleton.js";
import { getGoogleAuthOptions, getGoogleServiceAccount } from "./auth.js";

const GEMINI_CURRENT_TEXT_MODEL_IDS = [
  "gemini-4-carbon",
  "gemini-4-neon",
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-pro-preview",
  "gemini-3.1-flash-lite",
] as const;

const GEMINI_DEVELOPER_TEXT_MODEL_IDS = [
  "gemini-3.6-flash",
  "gemini-flash-latest",
  "gemini-flash-lite-latest",
] as const;

const GEMINI_VERTEX_TEXT_MODEL_IDS = ["gemini-3.7-flash", "gemini-3.5-flash"] as const;

export const GEMINI_TEXT_MODEL_IDS = [
  ...GEMINI_CURRENT_TEXT_MODEL_IDS,
  ...GEMINI_DEVELOPER_TEXT_MODEL_IDS,
  ...GEMINI_VERTEX_TEXT_MODEL_IDS,
  // Existing selections still validate even when a newer model is recommended.
  "gemini-4-argon",
  "gemini-3-flash-preview",
  "gemini-2.5-pro",
] as const;

export function listGeminiTextModelIds(backend: GeminiBackend): readonly GeminiTextModelId[] {
  const backendIds =
    backend === "vertex" ? GEMINI_VERTEX_TEXT_MODEL_IDS : GEMINI_DEVELOPER_TEXT_MODEL_IDS;
  return [...GEMINI_CURRENT_TEXT_MODEL_IDS, ...backendIds];
}

export const GEMINI_CURRENT_IMAGE_MODEL_IDS = [
  "gemini-nano-banana-2.1",
  "gemini-3-pro-image",
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
] as const;

export const GEMINI_IMAGE_MODEL_IDS = [
  ...GEMINI_CURRENT_IMAGE_MODEL_IDS,
  // Existing accounts can still serve the preview IDs after their public retirement.
  "gemini-3-pro-image-preview",
  "gemini-3.1-flash-image-preview",
] as const;

export const GEMINI_MODEL_IDS = [...GEMINI_TEXT_MODEL_IDS, ...GEMINI_IMAGE_MODEL_IDS] as const;

export type GeminiModelId = (typeof GEMINI_MODEL_IDS)[number];
export type GeminiTextModelId = (typeof GEMINI_TEXT_MODEL_IDS)[number];
export type GeminiImageModelId = (typeof GEMINI_IMAGE_MODEL_IDS)[number];

export function isGeminiModelId(value: string): value is GeminiModelId {
  return (GEMINI_MODEL_IDS as readonly string[]).includes(value);
}

export function isGeminiTextModelId(value: string): value is GeminiTextModelId {
  return (GEMINI_TEXT_MODEL_IDS as readonly string[]).includes(value);
}

export function isGeminiImageModelId(value: string): value is GeminiImageModelId {
  return (GEMINI_IMAGE_MODEL_IDS as readonly string[]).includes(value);
}

const CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const DEFAULT_VERTEX_LOCATION = "global";

export type GeminiConfiguration = {
  readonly projectId?: string;
  readonly location?: string;
};

export type GeminiBackend = "vertex" | "api";

const geminiClientState = getRuntimeSingleton(Symbol.for("@ljoukov/llm.geminiClientState"), () => ({
  geminiConfiguration: {} as GeminiConfiguration,
  clientPromise: undefined as Promise<GoogleGenAI> | undefined,
}));

function normaliseConfigValue(value?: string | null): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function resolveGeminiApiKey(): string | undefined {
  loadLocalEnv();
  if (normaliseConfigValue(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)) {
    return undefined;
  }
  const raw = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  return normaliseConfigValue(raw);
}

export function getGeminiBackend(): GeminiBackend {
  return resolveGeminiApiKey() ? "api" : "vertex";
}

export function configureGemini(options: GeminiConfiguration = {}): void {
  const nextProjectId = normaliseConfigValue(options.projectId);
  const nextLocation = normaliseConfigValue(options.location);
  geminiClientState.geminiConfiguration = {
    projectId:
      nextProjectId !== undefined ? nextProjectId : geminiClientState.geminiConfiguration.projectId,
    location:
      nextLocation !== undefined ? nextLocation : geminiClientState.geminiConfiguration.location,
  };
  geminiClientState.clientPromise = undefined;
}

function resolveProjectId(): string {
  const override = geminiClientState.geminiConfiguration.projectId;
  if (override) {
    return override;
  }
  const serviceAccount = getGoogleServiceAccount();
  return serviceAccount.projectId;
}

function resolveLocation(): string {
  const override = geminiClientState.geminiConfiguration.location;
  if (override) {
    return override;
  }
  return DEFAULT_VERTEX_LOCATION;
}

export async function getGeminiClient(): Promise<GoogleGenAI> {
  if (!geminiClientState.clientPromise) {
    geminiClientState.clientPromise = Promise.resolve().then(() => {
      const apiKey = resolveGeminiApiKey();
      if (apiKey) {
        return new GoogleGenAI({ apiKey });
      }
      const projectId = resolveProjectId();
      const location = resolveLocation();
      const googleAuthOptions = getGoogleAuthOptions(CLOUD_PLATFORM_SCOPE);
      return new GoogleGenAI({
        vertexai: true,
        project: projectId,
        location,
        googleAuthOptions: googleAuthOptions as GoogleGenAIOptions["googleAuthOptions"],
      });
    });
  }
  return geminiClientState.clientPromise;
}
