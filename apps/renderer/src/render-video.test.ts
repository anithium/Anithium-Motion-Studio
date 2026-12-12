import assert from "node:assert/strict";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { renderManifestSchema } from "@anithium/shared";
import { renderVideo } from "./render-video.js";

test("renders a scene with an in-memory image asset into an MP4", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-image-test-"));
  const outputPath = join(temporaryDirectory, "image-scene.mp4");

  try {
    const imageBuffer = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 4,
        background: { r: 30, g: 105, b: 160, alpha: 1 },
      },
    }).png().toBuffer();

    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      scenes: [{
        id: "image-scene",
        kicker: "ANITHIUM / VISUAL TEST",
        headline: "TOPIC-SPECIFIC VISUAL",
        durationFrames: 1,
        imageAsset: {
          storageKey: "images/test-background.png",
          mimeType: "image/png",
        },
      }],
    });

    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      assetBuffers: {
        "images/test-background.png": imageBuffer,
      },
    });

    const outputStats = await stat(result.outputPath);
    assert.equal(result.totalFrames, 1);
    assert.ok(outputStats.size > 0);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("fails clearly when a render manifest references an image without a buffer", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-missing-image-test-"));
  const outputPath = join(temporaryDirectory, "missing-image.mp4");

  try {
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      scenes: [{
        id: "missing-image",
        headline: "IMAGE REQUIRED",
        durationFrames: 1,
        imageAsset: {
          storageKey: "images/missing.png",
          mimeType: "image/png",
        },
      }],
    });

    await assert.rejects(
      () => renderVideo(manifest, { outputPath, concurrency: 1 }),
      /Missing image asset buffer/,
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
