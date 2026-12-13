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

test("composites independently timed foreground visual layers into exported MP4 frames", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-visual-layer-test-"));
  const outputPath = join(temporaryDirectory, "visual-layer-scene.mp4");

  try {
    const stickerSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#75C6B5"/><path d="M19 33 L28 42 L46 22" fill="none" stroke="#101B27" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    );
    const stickerBuffer = await sharp(stickerSvg).png().toBuffer();
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      scenes: [{
        id: "visual-layer-scene",
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "PROTECT EACH TENANT",
        durationFrames: 12,
        visualLayers: [{
          id: "security-sticker",
          storageKey: "images/security-sticker.png",
          mimeType: "image/png",
          role: "STICKER",
          x: 0.68,
          y: 0.28,
          width: 0.2,
          height: 0.2,
          rotation: -8,
          opacity: 0.92,
          startSeconds: 0,
          durationSeconds: 1,
          entrance: "POP",
          loop: "FLOAT",
          exit: "FADE",
        }],
      }],
    });

    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      assetBuffers: { "images/security-sticker.png": stickerBuffer },
    });

    const outputStats = await stat(result.outputPath);
    assert.equal(result.totalFrames, 12);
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

test("mixes a looped background music track with the continuous project voiceover", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-music-mix-test-"));
  const voicePath = join(temporaryDirectory, "voice.wav");
  const musicPath = join(temporaryDirectory, "music.wav");
  const outputPath = join(temporaryDirectory, "music-mix.mp4");

  async function createTone(path: string, frequency: number) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=0.2`,
        "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", path,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error("Unable to create audio fixture: " + stderr));
      });
    });
  }

  try {
    await createTone(voicePath, 440);
    await createTone(musicPath, 220);
    const voiceBuffer = await readFile(voicePath);
    const musicBuffer = await readFile(musicPath);
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      voiceoverTrack: {
        storageKey: "audios/voice.wav",
        mimeType: "audio/wav",
      },
      musicTrack: {
        storageKey: "audios/music.wav",
        mimeType: "audio/wav",
        volume: 0.12,
        fadeInSeconds: 0.08,
        fadeOutSeconds: 0.12,
      },
      scenes: [
        { id: "music-scene-one", headline: "VOICE + MUSIC", durationFrames: 3 },
        { id: "music-scene-two", headline: "SYNCED TO VIDEO", durationFrames: 3 },
      ],
    });

    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      audioAssetBuffers: {
        "audios/voice.wav": voiceBuffer,
        "audios/music.wav": musicBuffer,
      },
    });
    assert.equal(result.totalFrames, 6);
    assert.ok((await stat(result.outputPath)).size > 0);

    const audioProbe = await new Promise<string>((resolve, reject) => {
      const child = spawn("ffprobe", [
        "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=codec_type,codec_name",
        "-of", "csv=p=0",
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
        else reject(new Error("FFprobe could not inspect mixed audio: " + stderr));
      });
    });
    assert.match(audioProbe, /audio/);
    assert.match(audioProbe, /aac/);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test("allows a background music track without a voiceover track", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-music-only-test-"));
  const musicPath = join(temporaryDirectory, "music.wav");
  const outputPath = join(temporaryDirectory, "music-only.mp4");

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "sine=frequency=330:duration=0.2",
        "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", musicPath,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error("Unable to create music fixture: " + stderr));
      });
    });

    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      musicTrack: {
        storageKey: "audios/music-only.wav",
        mimeType: "audio/wav",
        volume: 0.2,
        fadeInSeconds: 0,
        fadeOutSeconds: 0.1,
      },
      scenes: [{ id: "music-only-scene", headline: "MUSIC BED", durationFrames: 6 }],
    });
    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      audioAssetBuffers: { "audios/music-only.wav": await readFile(musicPath) },
    });
    assert.equal(result.totalFrames, 6);
    assert.ok((await stat(result.outputPath)).size > 0);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});


test("mixes multiple independently timed SFX layers with the continuous voiceover", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-render-sfx-layers-test-"));
  const voicePath = join(temporaryDirectory, "voice.wav");
  const effectPath = join(temporaryDirectory, "effect.wav");
  const outputPath = join(temporaryDirectory, "sfx-layers.mp4");

  async function createTone(path: string, frequency: number, duration: number) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=${duration}`,
        "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", path,
      ], { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error("Unable to create SFX fixture: " + stderr));
      });
    });
  }

  try {
    await createTone(voicePath, 440, 0.5);
    await createTone(effectPath, 880, 0.18);
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 360,
      height: 640,
      fps: 12,
      voiceoverTrack: { storageKey: "audio/voice.wav", mimeType: "audio/wav" },
      audioLayers: [
        {
          id: "intro-impact",
          storageKey: "audio/effect.wav",
          mimeType: "audio/wav",
          kind: "SFX",
          startSeconds: 0.05,
          durationSeconds: 0.18,
          volume: 0.72,
          fadeInSeconds: 0.02,
          fadeOutSeconds: 0.04,
        },
        {
          id: "transition-whoosh",
          storageKey: "audio/effect.wav",
          mimeType: "audio/wav",
          kind: "SFX",
          startSeconds: 0.28,
          durationSeconds: 0.2,
          volume: 0.36,
          fadeInSeconds: 0.04,
          fadeOutSeconds: 0.06,
        },
      ],
      scenes: [{ id: "sound-design-scene", headline: "SOUND DESIGN", durationFrames: 6 }],
    });
    const result = await renderVideo(manifest, {
      outputPath,
      concurrency: 1,
      audioAssetBuffers: {
        "audio/voice.wav": await readFile(voicePath),
        "audio/effect.wav": await readFile(effectPath),
      },
    });
    assert.equal(result.totalFrames, 6);
    assert.ok((await stat(result.outputPath)).size > 0);

    const audioProbe = await new Promise<string>((resolve, reject) => {
      const child = spawn("ffprobe", [
        "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=codec_type,codec_name,duration",
        "-of", "csv=p=0",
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
        else reject(new Error("FFprobe could not inspect SFX mix: " + stderr));
      });
    });
    assert.match(audioProbe, /audio/);
    assert.match(audioProbe, /aac/);
    assert.match(audioProbe, /0\.500/);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
