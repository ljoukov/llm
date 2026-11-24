import { describe, expect, it } from "vitest";

import { generateImages, generateText } from "../src/index.js";
import {
  assertIntegrationCredentialsForModels,
  resolveIntegrationRequestedImageModels,
} from "./integration-env.js";

const publicModels = resolveIntegrationRequestedImageModels().filter(
  (ref) => ref.provider === "openai" && ref.access !== "subscription",
);

const prompt = "Draw a single flat blue circle on a plain ivory background. No text.";

function expectSquarePng(data: Buffer) {
  expect(data.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(data.readUInt32BE(16)).toBe(1024);
  expect(data.readUInt32BE(20)).toBe(1024);
}

describe.concurrent("integration: public OpenAI image generation", () => {
  if (publicModels.length === 0) it.skip("requires a public OpenAI image model", () => {});
  for (const ref of publicModels) {
    it(`${ref.model}: generates and edits single PNGs`, async () => {
      assertIntegrationCredentialsForModels([ref]);
      const options = {
        ...ref,
        stylePrompt: "Flat icon on an ivory background.",
        imageResolution: "1024x1024",
        imageQuality: "low",
        outputFormat: "png",
      } as const;
      const [original] = await generateImages({ ...options, imagePrompts: [prompt] });
      if (!original) throw new Error("OpenAI returned no generated image.");
      expect(original.mimeType).toBe("image/png");
      expectSquarePng(original.data);

      const [edited] = await generateImages({
        ...options,
        styleImages: [original],
        imagePrompts: ["Change the blue circle to green. Keep the background and canvas size."],
      });
      if (!edited) throw new Error("OpenAI returned no edited image.");
      expect(edited.mimeType).toBe("image/png");
      expectSquarePng(edited.data);
    });

    it(`${ref.model}: renders through the Responses image tool`, async () => {
      assertIntegrationCredentialsForModels([ref]);
      const result = await generateText({
        provider: "openai",
        model: "gpt-6.2-sol",
        thinkingLevel: "low",
        input: `Use the image generation tool to generate this image. ${prompt}`,
        tools: [
          {
            type: "image-generation",
            model: ref.model,
            imageResolution: "1024x1024",
            imageQuality: "low",
            outputFormat: "png",
          },
        ],
      });
      const image = result.content?.parts.find((part) => part.type === "inlineData");
      if (!image) throw new Error("The Responses API returned no generated image.");
      expect(image.mimeType).toBe("image/png");
      expectSquarePng(Buffer.from(image.data, "base64"));
    });
  }
});
