export const OPENAI_MODEL_IDS = [
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6.1-terra",
  "gpt-6-luna",
] as const;

export type OpenAiModelId = (typeof OPENAI_MODEL_IDS)[number];

export function isOpenAiModelId(value: string): value is OpenAiModelId {
  return (OPENAI_MODEL_IDS as readonly string[]).includes(value);
}

export function supportsOpenAiUltrafast(model: string): boolean {
  return model === "gpt-6.2-astra" || model === "gpt-6.2-sol";
}

export const OPENAI_IMAGE_MODEL_IDS = ["gpt-image-2.6-sunburst", "gpt-image-2.6-flare"] as const;
export const DEFAULT_OPENAI_IMAGE_MODEL_ID = OPENAI_IMAGE_MODEL_IDS[0];
export type OpenAiImageModelId = (typeof OPENAI_IMAGE_MODEL_IDS)[number];

export function isOpenAiImageModelId(value: string): value is OpenAiImageModelId {
  return (OPENAI_IMAGE_MODEL_IDS as readonly string[]).includes(value);
}

export const CHATGPT_IMAGE_MODEL_IDS = ["gpt-image-2"] as const;
export const OPENAI_SUBSCRIPTION_IMAGE_MODEL_IDS = CHATGPT_IMAGE_MODEL_IDS;
export const DEFAULT_OPENAI_SUBSCRIPTION_IMAGE_MODEL_ID = OPENAI_SUBSCRIPTION_IMAGE_MODEL_IDS[0];
export const isOpenAiSubscriptionImageModelId = isChatGptImageModelId;
export type ChatGptImageModelId = (typeof CHATGPT_IMAGE_MODEL_IDS)[number];

export function isChatGptImageModelId(value: string): value is ChatGptImageModelId {
  return (CHATGPT_IMAGE_MODEL_IDS as readonly string[]).includes(value);
}

export const OPENAI_GPT_IMAGE_2_POPULAR_RESOLUTIONS = [
  "1024x1024",
  "1536x1024",
  "1024x1536",
  "2048x2048",
  "2048x1152",
  "3840x2160",
  "2160x3840",
] as const;
export type OpenAiGptImage2PopularResolution =
  (typeof OPENAI_GPT_IMAGE_2_POPULAR_RESOLUTIONS)[number];

export const OPENAI_GPT_IMAGE_2_AUTO_RESOLUTION = "auto" as const;

export const OPENAI_GPT_IMAGE_2_SEMANTIC_SIZES = ["square", "landscape", "portrait"] as const;
export type OpenAiGptImage2SemanticSize = (typeof OPENAI_GPT_IMAGE_2_SEMANTIC_SIZES)[number];
export type OpenAiGptImage2Size = OpenAiGptImage2SemanticSize | "auto";

export const OPENAI_GPT_IMAGE_2_SEMANTIC_SIZE_RESOLUTIONS = {
  square: "1024x1024",
  landscape: "1536x1024",
  portrait: "1024x1536",
} as const satisfies Record<OpenAiGptImage2SemanticSize, OpenAiGptImage2PopularResolution>;

export function resolveOpenAiGptImage2Size(
  value: OpenAiGptImage2Size,
): OpenAiGptImage2ListedResolution {
  return value === "auto" ? value : OPENAI_GPT_IMAGE_2_SEMANTIC_SIZE_RESOLUTIONS[value];
}

export const OPENAI_GPT_IMAGE_2_RESOLUTIONS = [
  ...OPENAI_GPT_IMAGE_2_POPULAR_RESOLUTIONS,
  OPENAI_GPT_IMAGE_2_AUTO_RESOLUTION,
] as const;
export type OpenAiGptImage2ListedResolution = (typeof OPENAI_GPT_IMAGE_2_RESOLUTIONS)[number];
export type OpenAiGptImage2CustomResolution = `${number}x${number}`;
export type OpenAiGptImage2Resolution =
  | OpenAiGptImage2ListedResolution
  | OpenAiGptImage2CustomResolution;

export const OPENAI_GPT_IMAGE_2_SIZE_CONSTRAINTS = {
  maxEdgePixels: 3840,
  edgeMultiplePixels: 16,
  maxLongToShortEdgeRatio: 3,
  minTotalPixels: 655_360,
  maxTotalPixels: 8_294_400,
  experimentalTotalPixelsThreshold: 3_686_400,
} as const;

export type OpenAiGptImage2ResolutionValidationResult =
  | { readonly valid: true }
  | { readonly valid: false; readonly reason: string };

export function validateOpenAiGptImage2Resolution(
  value: string,
): OpenAiGptImage2ResolutionValidationResult {
  if (value === OPENAI_GPT_IMAGE_2_AUTO_RESOLUTION) {
    return { valid: true };
  }

  const match = /^([1-9]\d*)x([1-9]\d*)$/.exec(value);
  if (!match) {
    return { valid: false, reason: 'Expected "auto" or a WIDTHxHEIGHT pixel string.' };
  }

  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) {
    return { valid: false, reason: "Width and height must be safe integer pixel counts." };
  }

  const constraints = OPENAI_GPT_IMAGE_2_SIZE_CONSTRAINTS;
  if (width > constraints.maxEdgePixels || height > constraints.maxEdgePixels) {
    return {
      valid: false,
      reason: `Width and height must each be at most ${constraints.maxEdgePixels}px.`,
    };
  }

  if (
    width % constraints.edgeMultiplePixels !== 0 ||
    height % constraints.edgeMultiplePixels !== 0
  ) {
    return {
      valid: false,
      reason: `Width and height must each be multiples of ${constraints.edgeMultiplePixels}px.`,
    };
  }

  const totalPixels = width * height;
  if (totalPixels < constraints.minTotalPixels || totalPixels > constraints.maxTotalPixels) {
    return {
      valid: false,
      reason: `Total pixels must be between ${constraints.minTotalPixels} and ${constraints.maxTotalPixels}.`,
    };
  }

  const longEdge = Math.max(width, height);
  const shortEdge = Math.min(width, height);
  if (longEdge / shortEdge > constraints.maxLongToShortEdgeRatio) {
    return {
      valid: false,
      reason: `The long edge must be at most ${constraints.maxLongToShortEdgeRatio}:1 relative to the short edge.`,
    };
  }

  return { valid: true };
}

export const OPENAI_GPT_IMAGE_2_QUALITY_LEVELS = ["low", "medium", "high", "auto"] as const;
export type OpenAiGptImage2Quality = (typeof OPENAI_GPT_IMAGE_2_QUALITY_LEVELS)[number];

export const OPENAI_IMAGE_QUALITY_LEVELS = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "auto",
] as const;
export type OpenAiImageQuality = (typeof OPENAI_IMAGE_QUALITY_LEVELS)[number];

export const OPENAI_GPT_IMAGE_2_OUTPUT_FORMATS = ["png", "jpeg", "webp"] as const;
export type OpenAiGptImage2OutputFormat = (typeof OPENAI_GPT_IMAGE_2_OUTPUT_FORMATS)[number];

export const OPENAI_GPT_IMAGE_2_BACKGROUNDS = ["opaque", "auto"] as const;
export type OpenAiGptImage2Background = (typeof OPENAI_GPT_IMAGE_2_BACKGROUNDS)[number];

export const OPENAI_GPT_IMAGE_2_MODERATION_LEVELS = ["low", "auto"] as const;
export type OpenAiGptImage2Moderation = (typeof OPENAI_GPT_IMAGE_2_MODERATION_LEVELS)[number];

export const OPENAI_GPT_IMAGE_2_PARTIAL_IMAGE_COUNTS = [0, 1, 2, 3] as const;
export type OpenAiGptImage2PartialImageCount =
  (typeof OPENAI_GPT_IMAGE_2_PARTIAL_IMAGE_COUNTS)[number];

export const OPENAI_GPT_IMAGE_2_NUM_IMAGES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type OpenAiGptImage2NumImages = (typeof OPENAI_GPT_IMAGE_2_NUM_IMAGES)[number];

export const CHATGPT_MODEL_IDS = OPENAI_MODEL_IDS;

export const OPENAI_SUBSCRIPTION_MODEL_IDS = CHATGPT_MODEL_IDS;
export type OpenAiSubscriptionModelId = ChatGptModelId;
export const isOpenAiSubscriptionModelId = isChatGptModelId;

export const EXPERIMENTAL_CHATGPT_MODEL_PREFIX = "experimental-chatgpt-" as const;

export type ListedChatGptModelId = (typeof CHATGPT_MODEL_IDS)[number];
export type ExperimentalChatGptModelId = `${typeof EXPERIMENTAL_CHATGPT_MODEL_PREFIX}${string}`;
export type ChatGptModelId = ListedChatGptModelId | ExperimentalChatGptModelId;

export function isExperimentalChatGptModelId(value: string): value is ExperimentalChatGptModelId {
  return (
    value.startsWith(EXPERIMENTAL_CHATGPT_MODEL_PREFIX) &&
    value.length > EXPERIMENTAL_CHATGPT_MODEL_PREFIX.length
  );
}

export function isChatGptModelId(value: string): value is ChatGptModelId {
  return (
    (CHATGPT_MODEL_IDS as readonly string[]).includes(value) || isExperimentalChatGptModelId(value)
  );
}

export function resolveOpenAiProviderModel(model: OpenAiModelId): string {
  return model;
}

export function resolveOpenAiServiceTier(
  speed?: "standard" | "fast" | "ultrafast",
): "default" | "fast" | "ultrafast" | undefined {
  return speed === "standard" ? "default" : speed;
}

export function stripChatGptPrefix(model: ChatGptModelId): string {
  if (isExperimentalChatGptModelId(model)) {
    return model.slice(EXPERIMENTAL_CHATGPT_MODEL_PREFIX.length);
  }
  return model;
}

export function resolveChatGptProviderModel(model: ChatGptModelId): string {
  return stripChatGptPrefix(model);
}

export function resolveChatGptServiceTier(
  speed?: "standard" | "fast" | "ultrafast",
): "default" | "priority" | "ultrafast" | undefined {
  return speed === "standard" ? "default" : speed === "fast" ? "priority" : speed;
}
