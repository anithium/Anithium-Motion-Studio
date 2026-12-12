import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import sharp from "sharp";
import { renderManifestSchema, type RenderManifest } from "@anithium/shared";
import { createFrameSvg, getActiveScene } from "./svg/create-frame.js";

type RenderOptions = {
  outputPath: string;
  concurrency?: number;
  onProgress?: (completed: number, total: number) => void | Promise<void>;
  assetBuffers?: Readonly<Record<string, Buffer>>;
  videoAssetBuffers?: Readonly<Record<string, Buffer>>;
};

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

        tasks.push(frameImage.png().toFile(framePath));
      }

      await Promise.all(tasks);
      await options.onProgress?.(batchEnd, totalFrames);
    }

    await runFfmpeg([
      "-hide_banner", "-loglevel", "error", "-y",
      "-framerate", String(manifest.fps),
      "-i", join(frameDirectory, "frame-%06d.png"),
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "20",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      outputPath,
    ]);

    return { outputPath, totalFrames };
  } catch (error) {
    throw new Error(`Video render failed for ${basename(outputPath)}: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await rm(frameDirectory, { recursive: true, force: true });
  }
}
