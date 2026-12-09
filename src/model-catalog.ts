import { ANTHROPIC_MODEL_IDS } from "./anthropic/models.js";
import { getAnthropicPricing } from "./anthropic/pricing.js";
import {
  FIREWORKS_DECISION_MODEL_IDS,
  GOOGLE_DECISION_MODEL_IDS,
  OPENAI_DECISION_MODEL_IDS,
  TYPESAFE_DECISION_MODEL_IDS,
} from "./decisions/models.js";
import { FIREWORKS_MODEL_IDS } from "./fireworks/models.js";
import { getFireworksPricing } from "./fireworks/pricing.js";
import {
  GEMINI_CURRENT_IMAGE_MODEL_IDS,
  type GeminiBackend,
  listGeminiTextModelIds,
} from "./google/client.js";
import { getGeminiProPricing } from "./google/pricing.js";
import type { ModelReasoningOption } from "./model-reasoning.js";
import {
  getSupportedModelSpeeds,
  isRemovedServingAlias,
  type LlmAccess,
  type LlmProvider,
  type LlmSpeed,
} from "./model-selection.js";
import {
  OPENAI_IMAGE_MODEL_IDS,
  OPENAI_MODEL_IDS,
  OPENAI_SUBSCRIPTION_IMAGE_MODEL_IDS,
  OPENAI_SUBSCRIPTION_MODEL_IDS,
} from "./openai/models.js";
import { getOpenAiPricing } from "./openai/pricing.js";
import { getVercelModelCatalog, type VercelTokenPricing } from "./vercel/catalog.js";
import { discoverXaiModels } from "./xai/discovery.js";

/** All rates are USD per token. Missing fields indicate unknown prices. */
export type ModelTokenPricing = VercelTokenPricing;

export type LlmModelInfo = {
  readonly provider: LlmProvider;
  readonly access: LlmAccess;
  readonly model: string;
  readonly name?: string;
  readonly description?: string;
  readonly contextWindow?: number;
  readonly maxOutputTokens?: number;
  readonly type?: string;
  readonly capabilities?: readonly string[];
  /** Native controls reported by this route's catalogue; undefined means unknown, [] means none reported. */
  readonly reasoningOptions?: readonly ModelReasoningOption[];
  /** Provider-reported default; may be outside LlmThinkingLevel. Undefined means unknown. */
  readonly defaultReasoningEffort?: string;
  /** Supported serving modifiers; image and dedicated decision models have no speed modifier. */
  readonly supportedSpeeds: readonly LlmSpeed[];
  /** For subscriptions, these are API-equivalent rates rather than billed charges. */
  readonly pricing?: ModelTokenPricing;
  /** Native Decisions API rates when this model also has a separate text-generation price. */
  readonly decisionPricing?: ModelTokenPricing;
  /** Known rates by serving speed. Missing entries are unknown, never free. */
  readonly pricingBySpeed?: Readonly<Partial<Record<LlmSpeed, ModelTokenPricing>>>;
  readonly pricingSource?: "catalog" | "estimate";
};

export type ListModelsOptions = {
  readonly provider: LlmProvider;
  readonly access?: LlmAccess;
  /** Google text catalogue and pricing backend. Defaults to the Gemini Developer API. */
  readonly geminiBackend?: GeminiBackend;
  /** Return models supported by decide() on the selected route. */
  readonly capability?: "decisions";
  /** Bypass the Vercel RAM cache; concurrent refreshes still share one request. */
  readonly refresh?: boolean;
};

function pricesBySpeed(
  speeds: readonly LlmSpeed[],
  getPricing: (speed: LlmSpeed) => ModelTokenPricing | undefined,
): Readonly<Partial<Record<LlmSpeed, ModelTokenPricing>>> {
  const prices: Partial<Record<LlmSpeed, ModelTokenPricing>> = {};
  for (const speed of speeds) {
    const pricing = getPricing(speed);
    if (pricing) prices[speed] = pricing;
  }
  return prices;
}

/** Discover dynamic Vercel/xAI catalogues, or the supported local provider allowlist. */
export async function listModels(options: ListModelsOptions): Promise<readonly LlmModelInfo[]> {
  const { capability } = options;
  if (capability !== undefined && capability !== "decisions") {
    throw new Error(`Unsupported model capability: ${String(capability)}.`);
  }
  const models = await listProviderModels(options);
  if (!capability) return models;
  return models.filter(
    (model) => model.capabilities?.includes(capability) || model.type === "decision",
  );
}

async function listProviderModels(options: ListModelsOptions): Promise<readonly LlmModelInfo[]> {
  const { provider } = options;
  const access = options.access ?? "api";
  if (access !== "api" && access !== "subscription") {
    throw new Error(`Unsupported access: ${String(access)}.`);
  }
  if (access === "subscription" && !["openai", "anthropic", "xai"].includes(provider)) {
    throw new Error(`${provider} does not support subscription access.`);
  }
  if (options.capability === "decisions" && ["vercel", "anthropic", "xai"].includes(provider)) {
    return [];
  }
  if (provider === "vercel") {
    return (await getVercelModelCatalog({ refresh: options.refresh }))
      .filter(({ id }) => !isRemovedServingAlias(id))
      .map(({ id, ...model }) => ({
        provider,
        access,
        model: id,
        ...model,
        supportedSpeeds:
          model.type === "image" || model.type === "decision"
            ? []
            : getSupportedModelSpeeds({ provider, access, model: id }),
        pricingBySpeed: model.pricing ? { standard: model.pricing } : undefined,
        pricingSource: model.pricing ? "catalog" : undefined,
      }));
  }
  if (provider === "xai") {
    return (await discoverXaiModels(access)).map(({ id, ...model }) => ({
      provider,
      access,
      model: id,
      ...model,
      supportedSpeeds: getSupportedModelSpeeds({ provider, access, model: id }),
      pricingBySpeed: model.pricing ? { standard: model.pricing } : undefined,
      pricingSource: model.pricing ? "estimate" : undefined,
    }));
  }
  if (provider === "openai") {
    const ids = access === "subscription" ? OPENAI_SUBSCRIPTION_MODEL_IDS : OPENAI_MODEL_IDS;
    const imageIds =
      access === "subscription" ? OPENAI_SUBSCRIPTION_IMAGE_MODEL_IDS : OPENAI_IMAGE_MODEL_IDS;
    return [
      ...ids.map((model) => ({
        provider,
        access,
        model,
        type: "language",
        capabilities:
          access === "api" && OPENAI_DECISION_MODEL_IDS.some((id) => id === model)
            ? ["decisions"]
            : undefined,
        decisionPricing:
          access === "api" && OPENAI_DECISION_MODEL_IDS.some((id) => id === model)
            ? {
                inputRate: 0.1 / 1_000_000,
                outputRate: 0,
                cachedRate: 0.01 / 1_000_000,
                cacheWriteRate: 0.125 / 1_000_000,
              }
            : undefined,
        supportedSpeeds: getSupportedModelSpeeds({ provider, access, model }),
        pricing: getOpenAiPricing(model),
        pricingBySpeed: pricesBySpeed(
          getSupportedModelSpeeds({ provider, access, model }),
          (speed) => getOpenAiPricing(model, speed),
        ),
        pricingSource: "estimate" as const,
      })),
      ...imageIds.map((model) => ({ provider, access, model, type: "image", supportedSpeeds: [] })),
    ];
  }
  if (provider === "anthropic") {
    // Fable 5.1 remains callable by ID for existing selections.
    return ANTHROPIC_MODEL_IDS.filter((model) => model !== "claude-fable-5-1").map((model) => {
      const pricing = getAnthropicPricing(model);
      const supportedSpeeds = getSupportedModelSpeeds({ provider, access, model });
      return {
        provider,
        access,
        model,
        type: "language",
        supportedSpeeds,
        pricing: pricing
          ? {
              inputRate: pricing.inputRate,
              outputRate: pricing.outputRate,
              cachedRate: pricing.cachedRate,
              cacheWriteRate: pricing.cacheWrite5mRate,
            }
          : undefined,
        pricingBySpeed: pricesBySpeed(supportedSpeeds, (speed) => {
          const rates = getAnthropicPricing(model, 0, speed);
          return rates
            ? {
                inputRate: rates.inputRate,
                outputRate: rates.outputRate,
                cachedRate: rates.cachedRate,
                cacheWriteRate: rates.cacheWrite5mRate,
              }
            : undefined;
        }),
        pricingSource: "estimate",
      };
    });
  }
  if (provider === "fireworks") {
    return [
      ...FIREWORKS_MODEL_IDS.map((model) => ({
        provider,
        access,
        model,
        type: "language",
        supportedSpeeds: getSupportedModelSpeeds({ provider, access, model }),
        pricing: getFireworksPricing(model),
        pricingBySpeed: { standard: getFireworksPricing(model) },
        pricingSource: "estimate" as const,
      })),
      ...FIREWORKS_DECISION_MODEL_IDS.map((model) => ({
        provider,
        access,
        model,
        type: "decision",
        capabilities: ["decisions"],
        contextWindow: 262_144,
        supportedSpeeds: [],
        pricing: {
          inputRate: 0.042 / 1_000_000,
          outputRate: 0,
          cachedRate: 0.0084 / 1_000_000,
        },
        pricingSource: "estimate" as const,
      })),
    ];
  }
  if (provider === "typesafe") {
    return TYPESAFE_DECISION_MODEL_IDS.map((model) => ({
      provider,
      access,
      model,
      type: "decision",
      capabilities: ["decisions"],
      supportedSpeeds: [],
      pricing: { inputRate: 0.042 / 1_000_000, outputRate: 0 },
      pricingSource: "estimate",
    }));
  }
  if (provider === "google") {
    const backend = options.geminiBackend ?? "api";
    return [
      ...listGeminiTextModelIds(backend).map((model) => {
        const pricing = getGeminiProPricing(model, backend);
        return {
          provider,
          access,
          model,
          type: "language",
          supportedSpeeds: getSupportedModelSpeeds({ provider, access, model }),
          pricing: pricing
            ? {
                inputRate: pricing.inputRateLow,
                outputRate: pricing.outputRateLow,
                cachedRate: pricing.cachedRateLow,
              }
            : undefined,
          pricingSource: "estimate" as const,
        };
      }),
      ...GEMINI_CURRENT_IMAGE_MODEL_IDS.map((model) => ({
        provider,
        access,
        model,
        type: "image",
        supportedSpeeds: [],
      })),
      ...GOOGLE_DECISION_MODEL_IDS.map((model) => ({
        provider,
        access,
        model,
        type: "decision",
        capabilities: ["decisions"],
        contextWindow: 262_144,
        supportedSpeeds: [],
        pricing: { inputRate: 0.1 / 1_000_000, outputRate: 0 },
        pricingSource: "estimate" as const,
      })),
    ];
  }
  throw new Error(`Unsupported provider: ${String(provider)}.`);
}
