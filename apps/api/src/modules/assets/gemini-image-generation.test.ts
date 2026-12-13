import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeminiPlatformImageRequest,
  buildSceneImagePrompt,
  decodeGeneratedSceneImage,
  pngHasAlphaChannel,
} from "./gemini-image-generation.js";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const scene = {
  id: "scene-1",
  title: "Data isolation",
  headline: "KEEP TENANTS SEPARATE",
  body: "Two companies share infrastructure while their data remains isolated.",
  narration: "Multiple tenants share one application but never each other's data.",
  visualType: "DIAGRAM",
  visualBrief: "A shared central server with two separate data zones.",
  durationSeconds: 5,
};

test("decodes Gemini Interactions API image output", () => {
  const result = decodeGeneratedSceneImage({
    steps: [{
      type: "model_output",
      content: [{ type: "image", mime_type: "image/png", data: png.toString("base64") }],
    }],
  });
  assert.ok(result);
  assert.equal(result.mimeType, "image/png");
  assert.deepEqual(result.buffer, png);
});

test("supports the output_image convenience field", () => {
  const result = decodeGeneratedSceneImage({
    output_image: { mime_type: "image/jpeg", data: Buffer.from("image-bytes").toString("base64") },
  });
  assert.ok(result);
  assert.equal(result.mimeType, "image/jpeg");
});

test("rejects malformed base64 and unsupported image MIME types", () => {
  assert.equal(decodeGeneratedSceneImage({ output_image: { mime_type: "image/png", data: "bad!" } }), null);
  assert.equal(decodeGeneratedSceneImage({ output_image: { mime_type: "image/gif", data: png.toString("base64") } }), null);
});

test("image prompt preserves scene context and reserves negative space for motion typography", () => {
  const prompt = buildSceneImagePrompt(scene, "9:16");
  assert.match(prompt, /Data isolation/);
  assert.match(prompt, /KEEP TENANTS SEPARATE/);
  assert.match(prompt, /9:16/);
  assert.match(prompt, /negative space/);
  assert.match(prompt, /Do not draw any text/);
});


test("transparent sticker prompts request an isolated cutout with no backdrop", () => {
  const prompt = buildSceneImagePrompt(scene, "9:16", {
    transparentBackground: true,
    prompt: "A polished teal shield with a small amber lock.",
  });
  assert.match(prompt, /teal shield/);
  assert.match(prompt, /genuinely transparent background with alpha/);
  assert.match(prompt, /No background plate/);
  assert.match(prompt, /1:1 transparent PNG/);
});

test("PNG transparency validation accepts alpha channels and rejects opaque PNGs", () => {
  const rgbaPngHeader = Buffer.alloc(26);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(rgbaPngHeader);
  rgbaPngHeader[25] = 6;
  assert.equal(pngHasAlphaChannel(rgbaPngHeader), true);

  const rgbPngHeader = Buffer.from(rgbaPngHeader);
  rgbPngHeader[25] = 2;
  assert.equal(pngHasAlphaChannel(rgbPngHeader), false);
});


test("Nano Banana image requests use Google Cloud Interactions API image response format", () => {
  const request = buildGeminiPlatformImageRequest("gemini-nano-banana-3", "A server architecture.", "9:16");
  assert.equal(request.model, "gemini-nano-banana-3");
  assert.equal(request.background, false);
  assert.equal(request.store, false);
  assert.deepEqual(request.response_format, [{
    type: "image",
    mime_type: "image/png",
    image_size: "1K",
    aspect_ratio: "9:16",
    background: "opaque",
    delivery: "inline",
  }]);
});

test("transparent image requests use PNG alpha output in a square 2K canvas", () => {
  const request = buildGeminiPlatformImageRequest("gemini-nano-banana-3", "A shield cutout.", "9:16", {
    transparentBackground: true,
  });
  assert.deepEqual(request.response_format, [{
    type: "image",
    mime_type: "image/png",
    image_size: "2K",
    aspect_ratio: "1:1",
    background: "transparent",
    delivery: "inline",
  }]);
});
