import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSceneImagePrompt,
  decodeGeneratedSceneImage,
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
