import type { GeminiBackend } from "./client.js";

export type GeminiProPricing = {
  readonly threshold: number;
  readonly inputRateLow: number;
  readonly inputRateHigh: number;
  readonly cachedRateLow: number;
  readonly cachedRateHigh: number;
  readonly outputRateLow: number;
  readonly outputRateHigh: number;
};

export type GeminiImagePricing = {
  readonly inputRate: number;
  readonly cachedRate: number;
  readonly outputTextRate: number;
  readonly outputImageRate: number;
  readonly imagePrices: Record<string, number>;
};

// Standard paid Gemini Developer API and global Google Cloud pricing, verified November 24, 2026.
// https://aistudio.google.com/docs/pricing
// https://cloud.google.com/model-garden/pricing
function flatTextPricing(input: number, output: number, cached: number): GeminiProPricing {
  return {
    threshold: Number.POSITIVE_INFINITY,
    inputRateLow: input / 1_000_000,
    inputRateHigh: input / 1_000_000,
    cachedRateLow: cached / 1_000_000,
    cachedRateHigh: cached / 1_000_000,
    outputRateLow: output / 1_000_000,
    outputRateHigh: output / 1_000_000,
  };
}

const GEMINI_4_ARGON_CARBON_INTRO_PRICING = flatTextPricing(2, 10, 0.1);
const GEMINI_4_ARGON_CARBON_PRICING = flatTextPricing(4, 20, 0.2);
const GEMINI_4_ARGON_CARBON_PRICE_INCREASE_AT = Date.parse("2026-12-01T00:00:00Z");
const GEMINI_4_NEON_PRICING = flatTextPricing(3, 15, 0.15);
const GEMINI_4_HYDROGEN_PRICING = flatTextPricing(1.5, 7.5, 0.075);

const GEMINI_3_8_FLASH_INTRO_PRICING = flatTextPricing(0.75, 3.75, 0.075);
const GEMINI_3_8_FLASH_PRICING = flatTextPricing(1.5, 7.5, 0.15);
const GEMINI_3_8_FLASH_PRICE_INCREASE_AT = Date.parse("2027-01-01T00:00:00Z");

const GEMINI_3_FLASH_PREVIEW_PRICING = flatTextPricing(0.5, 3, 0.05);

// Concrete versions may be reported by the API when a supported latest alias is requested.
const GEMINI_3_5_FLASH_PRICING = flatTextPricing(1.5, 9, 0.15);
const GEMINI_3_5_FLASH_LITE_PRICING = flatTextPricing(0.3, 2.5, 0.03);
const GEMINI_3_1_FLASH_LITE_PRICING = flatTextPricing(0.25, 1.5, 0.025);

// The Developer API redirects retired request IDs and bills for the replacement model.
// https://aistudio.google.com/docs/changelog#10-08-2026
// https://aistudio.google.com/docs/changelog#11-02-2026
const GEMINI_3_5_FLASH_REDIRECT_AT = Date.parse("2026-10-08T00:00:00Z");
const GEMINI_2_5_REDIRECT_AT = Date.parse("2026-12-01T00:00:00Z");

// Gemini 3.1 Pro Standard rates: https://ai.google.dev/gemini-api/docs/pricing
const GEMINI_3_PRO_PREVIEW_PRICING: GeminiProPricing = {
  threshold: 200_000,
  inputRateLow: 2 / 1_000_000,
  inputRateHigh: 4 / 1_000_000,
  cachedRateLow: 0.2 / 1_000_000,
  cachedRateHigh: 0.4 / 1_000_000,
  outputRateLow: 12 / 1_000_000,
  outputRateHigh: 18 / 1_000_000,
};

// Pricing from Gemini 2.5 Pro public rates (per 1M tokens, USD):
// - Input: $1.25 (<=200k prompt tokens), $2.50 (>200k)
// - Output (including thinking): $10.00 (<=200k), $15.00 (>200k)
// - Context caching: $0.125 (<=200k), $0.25 (>200k)
const GEMINI_2_5_PRO_PRICING: GeminiProPricing = {
  threshold: 200_000,
  inputRateLow: 1.25 / 1_000_000,
  inputRateHigh: 2.5 / 1_000_000,
  cachedRateLow: 0.125 / 1_000_000,
  cachedRateHigh: 0.25 / 1_000_000,
  outputRateLow: 10 / 1_000_000,
  outputRateHigh: 15 / 1_000_000,
};

// Pricing from Gemini 2.5 Flash public rates (standard, text/image/video):
// - Input: $0.30
// - Output (including thinking): $2.50
// - Context caching: $0.03
const GEMINI_2_5_FLASH_PRICING: GeminiProPricing = {
  threshold: 200_000,
  inputRateLow: 0.3 / 1_000_000,
  inputRateHigh: 0.3 / 1_000_000,
  cachedRateLow: 0.03 / 1_000_000,
  cachedRateHigh: 0.03 / 1_000_000,
  outputRateLow: 2.5 / 1_000_000,
  outputRateHigh: 2.5 / 1_000_000,
};

// Pricing from Gemini 2.5 Flash Lite public rates (standard, text/image/video):
// - Input: $0.10
// - Output (including thinking): $0.40
// - Context caching: $0.01
const GEMINI_2_5_FLASH_LITE_PRICING: GeminiProPricing = {
  threshold: 200_000,
  inputRateLow: 0.1 / 1_000_000,
  inputRateHigh: 0.1 / 1_000_000,
  cachedRateLow: 0.01 / 1_000_000,
  cachedRateHigh: 0.01 / 1_000_000,
  outputRateLow: 0.4 / 1_000_000,
  outputRateHigh: 0.4 / 1_000_000,
};

const GEMINI_3_PRO_IMAGE_PRICING: GeminiImagePricing = {
  inputRate: 2 / 1_000_000,
  cachedRate: 0.2 / 1_000_000,
  outputTextRate: 12 / 1_000_000,
  outputImageRate: 120 / 1_000_000,
  imagePrices: {
    "1K": (1120 * 120) / 1_000_000,
    "2K": (1120 * 120) / 1_000_000,
    "4K": (2000 * 120) / 1_000_000,
  },
};

const GEMINI_3_1_FLASH_IMAGE_PRICING: GeminiImagePricing = {
  inputRate: 0.5 / 1_000_000,
  cachedRate: 0.05 / 1_000_000,
  outputTextRate: 3 / 1_000_000,
  outputImageRate: 60 / 1_000_000,
  imagePrices: {
    "512": (747 * 60) / 1_000_000,
    "1K": (1120 * 60) / 1_000_000,
    "2K": (1680 * 60) / 1_000_000,
    "4K": (2520 * 60) / 1_000_000,
  },
};

const GEMINI_NANO_BANANA_2_1_PRICING: GeminiImagePricing = {
  inputRate: 1.5 / 1_000_000,
  cachedRate: 0.15 / 1_000_000,
  outputTextRate: 7.5 / 1_000_000,
  outputImageRate: 30 / 1_000_000,
  imagePrices: {
    "1K": (1120 * 30) / 1_000_000,
    "2K": (1680 * 30) / 1_000_000,
    "4K": (3780 * 30) / 1_000_000,
  },
};

const GEMINI_3_1_FLASH_LITE_IMAGE_PRICING: GeminiImagePricing = {
  inputRate: 0.25 / 1_000_000,
  cachedRate: 0.025 / 1_000_000,
  outputTextRate: 1.5 / 1_000_000,
  outputImageRate: 30 / 1_000_000,
  imagePrices: { "1K": (1120 * 30) / 1_000_000 },
};

export function getGeminiProPricing(
  modelId: string,
  backend: GeminiBackend = "api",
): GeminiProPricing | undefined {
  const now = Date.now();
  const nativeModelId = modelId.slice(modelId.lastIndexOf("/") + 1);
  const flashPricing =
    now < GEMINI_3_8_FLASH_PRICE_INCREASE_AT
      ? GEMINI_3_8_FLASH_INTRO_PRICING
      : GEMINI_3_8_FLASH_PRICING;
  if (modelId.includes("gemini-4-argon") || nativeModelId === "gemini-4-carbon") {
    return now < GEMINI_4_ARGON_CARBON_PRICE_INCREASE_AT
      ? GEMINI_4_ARGON_CARBON_INTRO_PRICING
      : GEMINI_4_ARGON_CARBON_PRICING;
  }
  if (nativeModelId === "gemini-4-neon") {
    return GEMINI_4_NEON_PRICING;
  }
  if (nativeModelId === "gemini-4-hydrogen") {
    return GEMINI_4_HYDROGEN_PRICING;
  }
  if (
    modelId.includes("gemini-3.8-flash") ||
    modelId.includes("gemini-3.7-flash") ||
    modelId.includes("gemini-3.6-flash")
  ) {
    return flashPricing;
  }
  if (modelId.includes("gemini-2.5-pro")) {
    return backend === "api" && nativeModelId === "gemini-2.5-pro" && now >= GEMINI_2_5_REDIRECT_AT
      ? flashPricing
      : GEMINI_2_5_PRO_PRICING;
  }
  if (modelId.includes("gemini-3.5-flash-lite")) {
    return GEMINI_3_5_FLASH_LITE_PRICING;
  }
  if (nativeModelId === "gemini-3.1-flash-lite") {
    return GEMINI_3_1_FLASH_LITE_PRICING;
  }
  // As of November 24, 2026, the Developer API serves 3.8 Flash and 3.5 Flash-Lite
  // for these aliases. Concrete response model metadata takes precedence.
  if (nativeModelId === "gemini-flash-latest") {
    return backend === "api" ? flashPricing : GEMINI_3_5_FLASH_PRICING;
  }
  if (nativeModelId === "gemini-flash-lite-latest") {
    return backend === "api" ? GEMINI_3_5_FLASH_LITE_PRICING : GEMINI_2_5_FLASH_LITE_PRICING;
  }
  if (modelId.includes("gemini-3.5-flash")) {
    return backend === "api" && now >= GEMINI_3_5_FLASH_REDIRECT_AT
      ? flashPricing
      : GEMINI_3_5_FLASH_PRICING;
  }
  if (modelId.includes("gemini-2.5-flash-lite")) {
    return GEMINI_2_5_FLASH_LITE_PRICING;
  }
  if (modelId.includes("gemini-3-flash-preview")) {
    return GEMINI_3_FLASH_PREVIEW_PRICING;
  }
  if (modelId.includes("gemini-2.5-flash")) {
    return backend === "api" &&
      nativeModelId === "gemini-2.5-flash" &&
      now >= GEMINI_2_5_REDIRECT_AT
      ? GEMINI_3_5_FLASH_LITE_PRICING
      : GEMINI_2_5_FLASH_PRICING;
  }
  if (
    (modelId.includes("gemini-3-pro") || modelId.includes("gemini-3.1-pro")) &&
    !modelId.includes("image")
  ) {
    return GEMINI_3_PRO_PREVIEW_PRICING;
  }
  return undefined;
}

export function getGeminiImagePricing(modelId: string): GeminiImagePricing | undefined {
  switch (modelId.slice(modelId.lastIndexOf("/") + 1)) {
    case "gemini-nano-banana-2.1":
      return GEMINI_NANO_BANANA_2_1_PRICING;
    case "gemini-3.1-flash-lite-image":
      return GEMINI_3_1_FLASH_LITE_IMAGE_PRICING;
    case "gemini-3.1-flash-image":
    case "gemini-3.1-flash-image-preview":
      return GEMINI_3_1_FLASH_IMAGE_PRICING;
    case "gemini-3-pro-image":
    case "gemini-3-pro-image-preview":
      return GEMINI_3_PRO_IMAGE_PRICING;
    default:
      return undefined;
  }
}
