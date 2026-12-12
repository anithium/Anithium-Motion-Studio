import assert from "node:assert/strict";
import test from "node:test";
import { renderManifestSchema } from "@anithium/shared";
import { createFrameSvg, getActiveScene } from "./create-frame.js";

const manifest = renderManifestSchema.parse({
  version: 1,
  width: 1080,
  height: 1920,
  fps: 30,
  scenes: [
    {
      id: "scene-one",
      headline: "Image-backed scene",
      durationFrames: 60,
      imageAsset: {
        storageKey: "images/background.png",
        mimeType: "image/png",
      },
    },
    {
      id: "scene-two",
      headline: "Text-only scene",
      durationFrames: 60,
    },
  ],
});

test("selects the active scene for a render frame", () => {
  assert.equal(getActiveScene(manifest, 0).scene.id, "scene-one");
  assert.equal(getActiveScene(manifest, 60).scene.id, "scene-two");
});

test("renders image-backed scenes with a transparent composition base and readable overlay", () => {
  const svg = createFrameSvg(manifest, 0, true);

  assert.equal(svg.includes('<rect width="100%" height="100%" fill="#08090b"/>'), false);
  assert.equal(svg.includes('fill-opacity=".46"'), true);
  assert.equal(svg.includes("Image-backed scene"), true);
});

test("keeps the dark branded background when the scene has no image", () => {
  const svg = createFrameSvg(manifest, 60, false);

  assert.equal(svg.includes('<rect width="100%" height="100%" fill="#08090b"/>'), true);
  assert.equal(svg.includes('fill-opacity=".46"'), false);
});

test("escapes user-provided text before adding it to SVG markup", () => {
  const unsafeManifest = renderManifestSchema.parse({
    ...manifest,
    scenes: [{ id: "escape", headline: '<script>alert("x")</script>', durationFrames: 30 }],
  });
  const svg = createFrameSvg(unsafeManifest, 0);

  assert.equal(svg.includes("<script>"), false);
  assert.equal(svg.includes("&lt;script&gt;"), true);
});

test("rejects absolute and traversal-based image storage keys", () => {
  const base = {
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "unsafe",
      headline: "Unsafe path",
      durationFrames: 30,
      imageAsset: { storageKey: "../secrets/token.png", mimeType: "image/png" },
    }],
  };

  assert.equal(renderManifestSchema.safeParse(base).success, false);
  assert.equal(
    renderManifestSchema.safeParse({
      ...base,
      scenes: [{
        ...base.scenes[0],
        imageAsset: { storageKey: "/etc/passwd", mimeType: "image/png" },
      }],
    }).success,
    false,
  );
  assert.equal(
    renderManifestSchema.safeParse({
      ...base,
      scenes: [{
        ...base.scenes[0],
        imageAsset: { storageKey: "images\\\\outside.png", mimeType: "image/png" },
      }],
    }).success,
    false,
  );
});
