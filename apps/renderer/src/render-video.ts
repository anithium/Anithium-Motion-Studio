import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import sharp from "sharp";
import { renderManifestSchema, type RenderManifest } from "@anithium/shared";
import { createFrameSvg, getActiveScene } from "./svg/create-frame.js";
import { getVisualLayerFrameState } from "./visual-layer-composition.js";

type RenderOptions = {
  outputPath: string;
  concurrency?: number;
  onProgress?: (completed: number, total: number) => void | Promise<void>;
  assetBuffers?: Readonly<Record<string, Buffer>>;
  videoAssetBuffers?: Readonly<Record<string, Buffer>>;
  audioAssetBuffers?: Readonly<Record<string, Buffer>>;
};

async function createVisualLayerOverlay(
  sourceBuffer: Buffer,
  state: NonNullable<ReturnType<typeof getVisualLayerFrameState>>,
  opacity: number,
): Promise<Buffer> {
  const { data, info } = await sharp(sourceBuffer)
    .rotate(state.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .resize(state.width, state.height, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.channels !== 4) {
    throw new Error("A visual-layer image could not be decoded into an RGBA buffer.");
  }

  if (opacity < 1) {
    for (let index = 3; index < data.length; index += 4) {
      data[index] = Math.round((data[index] ?? 0) * opacity);
    }
  }

  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  }).png().toBuffer();
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let errorOutput = "";

    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      errorOutput = (errorOutput + chunk).slice(-8000);
    });
    child.on("error", (error) => {
      reject(new Error(`Unable to start FFmpeg. Install FFmpeg and ensure it is on PATH. ${error.message}`));
    });
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`FFmpeg exited with code ${code}. ${errorOutput}`));
    });
  });
}

function audioFileExtension(mimeType: string): string {
  switch (mimeType) {
    case "audio/mpeg": return ".mp3";
    case "audio/wav":
    case "audio/x-wav": return ".wav";
    case "audio/aac": return ".aac";
    case "audio/mp4": return ".m4a";
    default: throw new Error("Unsupported scene audio format: " + mimeType);
  }
}

async function createSceneAudioTrack(
  manifest: RenderManifest,
  audioAssetBuffers: Readonly<Record<string, Buffer>> | undefined,
  frameDirectory: string,
): Promise<string | undefined> {
  if (!manifest.scenes.some((scene) => scene.audioAsset)) return undefined;

  const segmentPaths: string[] = [];
  const sourcePaths = new Map<string, string>();

  for (const [sceneIndex, scene] of manifest.scenes.entries()) {
    const durationSeconds = (scene.durationFrames / manifest.fps).toFixed(6);
    const segmentPath = join(frameDirectory, `audio-scene-${sceneIndex}.wav`);

    if (scene.audioAsset) {
      const { storageKey, mimeType } = scene.audioAsset;
      const buffer = audioAssetBuffers?.[storageKey];
      if (!buffer) {
        throw new Error(`Missing audio asset buffer for render key: ${storageKey}`);
      }

      let sourcePath = sourcePaths.get(storageKey);
      if (!sourcePath) {
        sourcePath = join(frameDirectory, `audio-source-${sourcePaths.size}${audioFileExtension(mimeType)}`);
        await writeFile(sourcePath, buffer, { flag: "wx" });
        sourcePaths.set(storageKey, sourcePath);
      }

      await runFfmpeg([
        "-hide_banner", "-loglevel", "error", "-y",
        "-i", sourcePath,
        "-vn",
        "-af", `aresample=48000,apad,atrim=duration=${durationSeconds}`,
        "-ac", "2",
        "-ar", "48000",
        "-c:a", "pcm_s16le",
        segmentPath,
      ]);
    } else {
      await runFfmpeg([
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi",
        "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
        "-t", durationSeconds,
        "-c:a", "pcm_s16le",
        segmentPath,
      ]);
    }

    segmentPaths.push(segmentPath);
  }

  const concatListPath = join(frameDirectory, "audio-concat.txt");
  const concatList = segmentPaths.map((path) => `file '${path}'`).join("\n") + "\n";
  await writeFile(concatListPath, concatList, "utf8");

  const audioTrackPath = join(frameDirectory, "scene-audio-track.wav");
  await runFfmpeg([
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", concatListPath,
    "-c:a", "pcm_s16le",
    audioTrackPath,
  ]);

  return audioTrackPath;
}

async function createProjectVoiceoverTrack(
  manifest: RenderManifest,
  audioAssetBuffers: Readonly<Record<string, Buffer>> | undefined,
  frameDirectory: string,
): Promise<string | undefined> {
  if (!manifest.voiceoverTrack) return undefined;

  const { storageKey, mimeType } = manifest.voiceoverTrack;
  const buffer = audioAssetBuffers?.[storageKey];
  if (!buffer) {
    throw new Error(`Missing project voiceover buffer for render key: ${storageKey}`);
  }

  const sourcePath = join(frameDirectory, "project-voiceover-source" + audioFileExtension(mimeType));
  const outputPath = join(frameDirectory, "project-voiceover-track.wav");
  await writeFile(sourcePath, buffer, { flag: "wx" });
  const durationSeconds = (
    manifest.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0) / manifest.fps
  ).toFixed(6);

  await runFfmpeg([
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", sourcePath,
    "-vn",
    "-af", `aresample=48000,apad,atrim=duration=${durationSeconds}`,
    "-ac", "2",
    "-ar", "48000",
    "-c:a", "pcm_s16le",
    outputPath,
  ]);
  return outputPath;
}

async function createBackgroundMusicTrack(
  manifest: RenderManifest,
  audioAssetBuffers: Readonly<Record<string, Buffer>> | undefined,
  frameDirectory: string,
): Promise<string | undefined> {
  const track = manifest.musicTrack;
  if (!track || track.volume <= 0) return undefined;

  const buffer = audioAssetBuffers?.[track.storageKey];
  if (!buffer) {
    throw new Error(`Missing background music buffer for render key: ${track.storageKey}`);
  }

  const sourcePath = join(frameDirectory, "background-music-source" + audioFileExtension(track.mimeType));
  const outputPath = join(frameDirectory, "background-music-track.wav");
  await writeFile(sourcePath, buffer, { flag: "wx" });

  const duration = manifest.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0) / manifest.fps;
  const fadeIn = Math.min(track.fadeInSeconds, duration);
  const fadeOut = Math.min(track.fadeOutSeconds, duration);
  const filters = ["aresample=48000", `volume=${track.volume.toFixed(3)}`];
  if (fadeIn > 0) filters.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  if (fadeOut > 0) filters.push(`afade=t=out:st=${Math.max(0, duration - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
  filters.push(`apad`, `atrim=duration=${duration.toFixed(6)}`);

  await runFfmpeg([
    "-hide_banner", "-loglevel", "error", "-y",
    "-stream_loop", "-1",
    "-i", sourcePath,
    "-vn",
    "-af", filters.join(","),
    "-ac", "2",
    "-ar", "48000",
    "-c:a", "pcm_s16le",
    outputPath,
  ]);

  return outputPath;
}

async function createAudioLayerTracks(
  manifest: RenderManifest,
  audioAssetBuffers: Readonly<Record<string, Buffer>> | undefined,
  frameDirectory: string,
): Promise<string[]> {
  const layers = manifest.audioLayers ?? [];
  if (layers.length === 0) return [];

  const projectDuration = manifest.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0) / manifest.fps;
  const sourcePaths = new Map<string, string>();
  const outputPaths: string[] = [];

  for (const [index, layer] of layers.entries()) {
    if (layer.volume <= 0 || layer.startSeconds >= projectDuration) continue;
    const buffer = audioAssetBuffers?.[layer.storageKey];
    if (!buffer) {
      throw new Error(`Missing ${layer.kind.toLowerCase()} audio buffer for render key: ${layer.storageKey}`);
    }

    let sourcePath = sourcePaths.get(layer.storageKey);
    if (!sourcePath) {
      sourcePath = join(frameDirectory, `audio-layer-source-${sourcePaths.size}${audioFileExtension(layer.mimeType)}`);
      await writeFile(sourcePath, buffer, { flag: "wx" });
      sourcePaths.set(layer.storageKey, sourcePath);
    }

    const outputPath = join(frameDirectory, `audio-layer-${index}.wav`);
    const clipDuration = Math.min(layer.durationSeconds, projectDuration - layer.startSeconds);
    const fadeIn = Math.min(layer.fadeInSeconds, clipDuration);
    const fadeOut = Math.min(layer.fadeOutSeconds, Math.max(0, clipDuration - fadeIn));
    const delayMilliseconds = Math.round(layer.startSeconds * 1000);
    const filters = [
      "aresample=48000",
      `volume=${layer.volume.toFixed(3)}`,
      `apad=pad_dur=${clipDuration.toFixed(6)}`,
      `atrim=duration=${clipDuration.toFixed(6)}`,
    ];
    if (fadeIn > 0) filters.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
    if (fadeOut > 0) {
      filters.push(`afade=t=out:st=${Math.max(0, clipDuration - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
    }
    if (delayMilliseconds > 0) filters.push(`adelay=${delayMilliseconds}|${delayMilliseconds}`);
    filters.push("apad", `atrim=duration=${projectDuration.toFixed(6)}`);

    await runFfmpeg([
      "-hide_banner", "-loglevel", "error", "-y",
      "-i", sourcePath,
      "-vn",
      "-af", filters.join(","),
      "-ac", "2",
      "-ar", "48000",
      "-c:a", "pcm_s16le",
      outputPath,
    ]);
    outputPaths.push(outputPath);
  }

  return outputPaths;
}

async function mixAudioTracks(
  trackPaths: string[],
  durationSeconds: number,
  frameDirectory: string,
): Promise<string> {
  if (trackPaths.length === 0) throw new Error("At least one audio track is required for mixing.");
  if (trackPaths.length === 1) return trackPaths[0]!;
  const outputPath = join(frameDirectory, "final-audio-mix.wav");
  const duration = durationSeconds.toFixed(6);
  const inputs = trackPaths.flatMap((trackPath) => ["-i", trackPath]);
  const labels = trackPaths.map((_, index) => {
    return `[${index}:a]aresample=48000,volume=1.0[track${index}]`;
  }).join(";");
  const mixInputs = trackPaths.map((_, index) => `[track${index}]`).join("");
  const filter = labels + ";" + mixInputs +
    `amix=inputs=${trackPaths.length}:duration=longest:dropout_transition=0:normalize=0,` +
    "alimiter=limit=0.92,apad,atrim=duration=" + duration + "[mix]";

  await runFfmpeg([
    "-hide_banner", "-loglevel", "error", "-y",
    ...inputs,
    "-filter_complex", filter,
    "-map", "[mix]",
    "-ac", "2",
    "-ar", "48000",
    "-c:a", "pcm_s16le",
    outputPath,
  ]);
  return outputPath;
}

export async function renderVideo(
  input: unknown,
  options: RenderOptions,
): Promise<{ outputPath: string; totalFrames: number }> {
  const parsed = renderManifestSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(`Invalid render manifest: ${parsed.error.message}`);
  }

  const manifest: RenderManifest = parsed.data;
  const outputPath = resolve(options.outputPath);
  const frameDirectory = await mkdtemp(join(tmpdir(), "anithium-render-"));
  const totalFrames = manifest.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
  const concurrency = Math.max(1, Math.min(16, options.concurrency ?? 4));

  try {
    await mkdir(dirname(outputPath), { recursive: true });

    const videoFrameDirectories = new Map<string, string>();
    const videoSourcePaths = new Map<string, string>();
    const visualLayerOverlayCache = new Map<string, Buffer>();
    const maxVisualLayerOverlayCacheEntries = 96;

    for (const [sceneIndex, scene] of manifest.scenes.entries()) {
      if (!scene.videoAsset) continue;

      const storageKey = scene.videoAsset.storageKey;
      const videoBuffer = options.videoAssetBuffers?.[storageKey];
      if (!videoBuffer) {
        throw new Error(`Missing video asset buffer for render key: ${storageKey}`);
      }

      let sourcePath = videoSourcePaths.get(storageKey);
      if (!sourcePath) {
        const extension = scene.videoAsset.mimeType === "video/webm" ? ".webm" : ".mp4";
        sourcePath = join(frameDirectory, `video-source-${videoSourcePaths.size}${extension}`);
        await writeFile(sourcePath, videoBuffer, { flag: "wx" });
        videoSourcePaths.set(storageKey, sourcePath);
      }

      const sceneVideoDirectory = join(frameDirectory, `video-scene-${sceneIndex}`);
      await mkdir(sceneVideoDirectory, { recursive: true });
      await runFfmpeg([
        "-hide_banner", "-loglevel", "error", "-y",
        "-stream_loop", "-1",
        "-i", sourcePath,
        "-an",
        "-vf", `fps=${manifest.fps},scale=${manifest.width}:${manifest.height}:force_original_aspect_ratio=increase,crop=${manifest.width}:${manifest.height},setsar=1`,
        "-frames:v", String(scene.durationFrames),
        "-start_number", "0",
        join(sceneVideoDirectory, "frame-%06d.png"),
      ]);
      videoFrameDirectories.set(scene.id, sceneVideoDirectory);
    }

    for (let batchStart = 0; batchStart < totalFrames; batchStart += concurrency) {
      const batchEnd = Math.min(totalFrames, batchStart + concurrency);
      const tasks: Promise<unknown>[] = [];

      for (let frame = batchStart; frame < batchEnd; frame += 1) {
        const active = getActiveScene(manifest, frame);
        const { scene: activeScene, localFrame } = active;
        const imageKey = activeScene.imageAsset?.storageKey;
        const imageBuffer = imageKey ? options.assetBuffers?.[imageKey] : undefined;
        const videoFrameDirectory = videoFrameDirectories.get(activeScene.id);
        const videoFramePath = videoFrameDirectory
          ? join(videoFrameDirectory, `frame-${String(localFrame).padStart(6, "0")}.png`)
          : undefined;

        if (imageKey && !imageBuffer) {
          throw new Error(`Missing image asset buffer for render key: ${imageKey}`);
        }

        const svgBuffer = Buffer.from(createFrameSvg(manifest, frame, Boolean(imageBuffer || videoFramePath)));
        const framePath = join(frameDirectory, `frame-${String(frame).padStart(6, "0")}.png`);
        const frameImage = videoFramePath
          ? sharp(videoFramePath).composite([{ input: svgBuffer, blend: "over" }])
          : imageBuffer
            ? sharp(imageBuffer)
                .resize(manifest.width, manifest.height, { fit: "cover" })
                .composite([{ input: svgBuffer, blend: "over" }])
            : sharp(svgBuffer);
        const frameBuffer = await frameImage.png().toBuffer();
        const overlayComposites: Array<{ input: Buffer; left: number; top: number }> = [];

        for (const layer of activeScene.visualLayers ?? []) {
          const layerBuffer = options.assetBuffers?.[layer.storageKey];
          if (!layerBuffer) {
            throw new Error(`Missing visual-layer image buffer for render key: ${layer.storageKey}`);
          }
          const layerState = getVisualLayerFrameState(
            layer,
            manifest.width,
            manifest.height,
            localFrame,
            manifest.fps,
          );
          if (!layerState || layerState.opacity <= 0) continue;
          const cacheKey = [
            layer.storageKey,
            layerState.width,
            layerState.height,
            layerState.rotation.toFixed(2),
            layerState.opacity.toFixed(3),
          ].join("|");
          let overlayBuffer = visualLayerOverlayCache.get(cacheKey);
          if (!overlayBuffer) {
            overlayBuffer = await createVisualLayerOverlay(layerBuffer, layerState, layerState.opacity);
            if (visualLayerOverlayCache.size >= maxVisualLayerOverlayCacheEntries) {
              const oldestKey = visualLayerOverlayCache.keys().next().value;
              if (oldestKey) visualLayerOverlayCache.delete(oldestKey);
            }
            visualLayerOverlayCache.set(cacheKey, overlayBuffer);
          }
          overlayComposites.push({
            input: overlayBuffer,
            left: layerState.left,
            top: layerState.top,
          });
        }

        const completedFrame = overlayComposites.length > 0
          ? sharp(frameBuffer).composite(overlayComposites)
          : sharp(frameBuffer);
        tasks.push(completedFrame.png().toFile(framePath));
      }

      await Promise.all(tasks);
      await options.onProgress?.(batchEnd, totalFrames);
    }

    // Prefer the one continuous project narration when present. Per-scene audio remains supported for older projects.
    const speechTrackPath = manifest.voiceoverTrack
      ? await createProjectVoiceoverTrack(manifest, options.audioAssetBuffers, frameDirectory)
      : await createSceneAudioTrack(manifest, options.audioAssetBuffers, frameDirectory);
    const musicTrackPath = await createBackgroundMusicTrack(manifest, options.audioAssetBuffers, frameDirectory);
    const audioLayerPaths = await createAudioLayerTracks(manifest, options.audioAssetBuffers, frameDirectory);
    const durationSeconds = totalFrames / manifest.fps;
    const audioInputs = [
      speechTrackPath,
      musicTrackPath,
      ...audioLayerPaths,
    ].filter((path): path is string => Boolean(path));
    const audioTrackPath = audioInputs.length > 1
      ? await mixAudioTracks(audioInputs, durationSeconds, frameDirectory)
      : audioInputs[0];
    const ffmpegArgs = [
      "-hide_banner", "-loglevel", "error", "-y",
      "-framerate", String(manifest.fps),
      "-i", join(frameDirectory, "frame-%06d.png"),
    ];

    if (audioTrackPath) {
      ffmpegArgs.push("-i", audioTrackPath, "-map", "0:v:0", "-map", "1:a:0");
    }

    ffmpegArgs.push(
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "20",
      "-pix_fmt", "yuv420p",
    );

    if (audioTrackPath) {
      ffmpegArgs.push("-c:a", "aac", "-b:a", "192k", "-t", (totalFrames / manifest.fps).toFixed(6));
    }

    ffmpegArgs.push("-movflags", "+faststart", outputPath);
    await runFfmpeg(ffmpegArgs);

    return { outputPath, totalFrames };
  } catch (error) {
    throw new Error(`Video render failed for ${basename(outputPath)}: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await rm(frameDirectory, { recursive: true, force: true });
  }
}
