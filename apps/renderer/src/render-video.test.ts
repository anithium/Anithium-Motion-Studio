import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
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

test("composites a video background into scene frames before MP4 export", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-video-test-"));
  const sourcePath = join(temporaryDirectory, "source.mp4");
  const outputPath = join(temporaryDirectory, "video-scene.mp4");

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi",
        "-i", "color=c=blue:s=64x64:r=12:d=1",
        "-an",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        sourcePath,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let errorOutput = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { errorOutput = (errorOutput + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Unable to create test video. FFmpeg exited with code ${code}: ${errorOutput}`));
      });
    });

    const videoBuffer = await readFile(sourcePath);
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      scenes: [{
        id: "video-scene",
        visualType: "VIDEO",
        headline: "VIDEO BACKGROUND",
        durationFrames: 3,
        videoAsset: {
          storageKey: "videos/test-background.mp4",
          mimeType: "video/mp4",
        },
      }],
    });

    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      videoAssetBuffers: {
        "videos/test-background.mp4": videoBuffer,
      },
    });

    const outputStats = await stat(result.outputPath);
    assert.equal(result.totalFrames, 3);
    assert.ok(outputStats.size > 0);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("adds scene audio to the exported MP4 and pads it to the scene duration", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-audio-test-"));
  const sourcePath = join(temporaryDirectory, "voiceover.wav");
  const outputPath = join(temporaryDirectory, "audio-scene.mp4");

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi",
        "-i", "sine=frequency=660:duration=0.15",
        "-ac", "1",
        "-ar", "24000",
        "-c:a", "pcm_s16le",
        sourcePath,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let errorOutput = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { errorOutput = (errorOutput + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Unable to create test audio. FFmpeg exited with code ${code}: ${errorOutput}`));
      });
    });

    const audioBuffer = await readFile(sourcePath);
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      scenes: [
        { id: "silent-intro", headline: "INTRO", durationFrames: 3 },
        {
          id: "voiceover-scene",
          headline: "VOICEOVER",
          durationFrames: 6,
          audioAsset: { storageKey: "audios/voiceover.wav", mimeType: "audio/wav" },
        },
      ],
    });

    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      audioAssetBuffers: { "audios/voiceover.wav": audioBuffer },
    });

    assert.equal(result.totalFrames, 9);
    assert.ok((await stat(result.outputPath)).size > 0);

    const audioStream = await new Promise<string>((resolve, reject) => {
      const child = spawn("ffprobe", [
        "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=codec_type",
        "-of", "default=noprint_wrappers=1:nokey=1",
        outputPath,
      ], { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => { stdout += chunk; });
      child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(stdout.trim());
        else reject(new Error(`FFprobe failed with code ${code}: ${stderr}`));
      });
    });

    assert.equal(audioStream, "audio");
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


test("renders one project-wide voiceover continuously across all scenes", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-project-voiceover-test-"));
  const sourcePath = join(temporaryDirectory, "project-voiceover.wav");
  const outputPath = join(temporaryDirectory, "project-voiceover.mp4");

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=0.2",
        "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", sourcePath,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let errorOutput = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { errorOutput = (errorOutput + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error("Unable to create master voiceover fixture: " + errorOutput));
      });
    });

    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      voiceoverTrack: { storageKey: "audios/project-voiceover.wav", mimeType: "audio/wav" },
      scenes: [
        { id: "scene-one", headline: "FIRST SCENE", durationFrames: 3 },
        { id: "scene-two", headline: "SECOND SCENE", durationFrames: 3 },
      ],
    });
    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      audioAssetBuffers: { "audios/project-voiceover.wav": await readFile(sourcePath) },
    });
    assert.equal(result.totalFrames, 6);
    assert.ok((await stat(result.outputPath)).size > 0);

    const audioStream = await new Promise<string>((resolve, reject) => {
      const child = spawn("ffprobe", [
        "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_type,duration", "-of", "csv=p=0", outputPath,
      ], { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => { stdout += chunk; });
      child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(stdout.trim());
        else reject(new Error("FFprobe could not inspect the master voiceover: " + stderr));
      });
    });
    assert.match(audioStream, /^audio,0\.5/);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});


test("terminates an active FFmpeg video extraction when the render is cancelled", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-cancel-test-"));
  const sourcePath = join(temporaryDirectory, "source.mp4");
  const outputPath = join(temporaryDirectory, "cancelled.mp4");

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi",
        "-i", "color=c=blue:s=64x64:r=12:d=1",
        "-an",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        sourcePath,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let errorOutput = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { errorOutput = (errorOutput + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error("Unable to create cancellation fixture: " + errorOutput));
      });
    });

    const videoBuffer = await readFile(sourcePath);
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      scenes: [{
        id: "long-video-scene",
        visualType: "VIDEO",
        headline: "CANCEL THIS RENDER",
        durationFrames: 10800,
        videoAsset: {
          storageKey: "videos/long-background.mp4",
          mimeType: "video/mp4",
        },
      }],
    });
    const controller = new AbortController();
    const cancellationTimer = setTimeout(() => controller.abort(), 500);

    try {
      await assert.rejects(
        () => renderVideo(manifest, {
          outputPath,
          concurrency: 1,
          videoAssetBuffers: { "videos/long-background.mp4": videoBuffer },
          signal: controller.signal,
        }),
        (error: unknown) => error instanceof Error && error.name === "AbortError",
      );
    } finally {
      clearTimeout(cancellationTimer);
    }

    await assert.rejects(() => stat(outputPath));
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
