import { FIREWORKS_MODEL_IDS, type FireworksModelId, resolveFireworksModelId } from "./models.js";

export type FireworksPricing = {
  readonly inputRate: number;
  readonly cachedRate: number;
  readonly outputRate: number;
};

// Standard direct serverless rates in USD per token, verified 2026-11-24.
// https://docs.fireworks.ai/serverless/pricing
// https://fireworks.ai/models/fireworks/minimax-m3p1-flash
const FIREWORKS_PRICING: Record<FireworksModelId, FireworksPricing> = {
  "deepseek-v4.1-flash-1017": {
    inputRate: 0.3 / 1_000_000,
    cachedRate: 0.006 / 1_000_000,
    outputRate: 1.2 / 1_000_000,
  },
  "glm-5.3": {
    inputRate: 1.4 / 1_000_000,
    cachedRate: 0.26 / 1_000_000,
    outputRate: 4.4 / 1_000_000,
  },
  "kimi-k3": {
    inputRate: 3 / 1_000_000,
    cachedRate: 0.3 / 1_000_000,
    outputRate: 15 / 1_000_000,
  },
  "glm-5.3-flash": {
    inputRate: 0.15 / 1_000_000,
    cachedRate: 0.03 / 1_000_000,
    outputRate: 0.5 / 1_000_000,
  },
  "kimi-k3.1-pro": {
    inputRate: 2 / 1_000_000,
    cachedRate: 0.2 / 1_000_000,
    outputRate: 10 / 1_000_000,
  },
  "minimax-m3.1-flash": {
    inputRate: 0.15 / 1_000_000,
    cachedRate: 0.015 / 1_000_000,
    outputRate: 0.6 / 1_000_000,
  },
};

export function getFireworksPricing(modelId: string): FireworksPricing | undefined {
  const id = modelId.trim();
  const supportedId = FIREWORKS_MODEL_IDS.find(
    (candidate) => candidate === id || resolveFireworksModelId(candidate) === id,
  );
  return supportedId ? FIREWORKS_PRICING[supportedId] : undefined;
}
