import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname, resolve, join, relative, isAbsolute } from "node:path";
import { renderManifestSchema, type RenderManifest } from "@anithium/shared";
import { matchesFileSignature } from "../modules/assets/file-signature.js";
import { renderVideo } from "@anithium/renderer";
import { alignProjectVoiceoverLocally } from "../modules/render-jobs/voiceover-alignment.service.js";
import { env } from "../config/env.js";
import { prisma } from "../infrastructure/database/prisma.js";
import {
  getRenderWorkerLeaseCutoff,
  renderAttemptStorageKey,
  RENDER_WORKER_HEARTBEAT_INTERVAL_MS,
  RENDER_WORKER_MAX_ATTEMPTS,
} from "./render-worker-lease.js";

type ClaimedRenderJob = {
  id: string;
  manifest: unknown;
  leaseId: string;
  previousLeaseId: string | null;
};

const outputDirectory = resolve(env.RENDER_OUTPUT_DIRECTORY);
const mediaDirectory = resolve(env.MEDIA_LOCAL_DIRECTORY);

async function loadImageAssets(manifest: RenderManifest): Promise<Record<string, Buffer>> {
  const imageAssets = new Map<string, "image/jpeg" | "image/png" | "image/webp" | "image/gif">();

  for (const scene of manifest.scenes) {
    if (scene.imageAsset) {
      imageAssets.set(scene.imageAsset.storageKey, scene.imageAsset.mimeType);
    }
  }

  if (imageAssets.size > 20) {
    throw new Error("A render may use no more than 20 distinct background images.");
  }

  const buffers: Record<string, Buffer> = Object.create(null) as Record<string, Buffer>;
  let totalBytes = 0;

  for (const [storageKey, mimeType] of imageAssets) {
    const filePath = resolve(mediaDirectory, storageKey);
    const pathFromRoot = relative(mediaDirectory, filePath);

    if (pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) {
      throw new Error("A render image asset resolved outside the media storage directory.");
    }

    const buffer = await readFile(filePath);
    if (buffer.byteLength === 0 || buffer.byteLength > 25 * 1024 * 1024) {
      throw new Error("A render image asset is empty or exceeds the 25 MB image limit.");
    }

    totalBytes += buffer.byteLength;
    if (totalBytes > 100 * 1024 * 1024) {
      throw new Error("The selected scene images exceed the 100 MB total render asset limit.");
    }

    if (!matchesFileSignature(mimeType, buffer.subarray(0, 16))) {
      throw new Error("A render image asset no longer matches its stored media type.");
    }

    buffers[storageKey] = buffer;
  }

  return buffers;
}

async function loadVideoAssets(manifest: RenderManifest): Promise<Record<string, Buffer>> {
  const videoAssets = new Map<string, "video/mp4" | "video/webm">();

  for (const scene of manifest.scenes) {
    if (scene.videoAsset) {
      videoAssets.set(scene.videoAsset.storageKey, scene.videoAsset.mimeType);
    }
  }

  if (videoAssets.size > 5) {
    throw new Error("A render may use no more than five distinct background video clips.");
  }

  const buffers: Record<string, Buffer> = Object.create(null) as Record<string, Buffer>;
  let totalBytes = 0;

  for (const [storageKey, mimeType] of videoAssets) {
    const filePath = resolve(mediaDirectory, storageKey);
    const pathFromRoot = relative(mediaDirectory, filePath);

    if (pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) {
      throw new Error("A render video asset resolved outside the media storage directory.");
    }

    const buffer = await readFile(filePath);
    if (buffer.byteLength === 0 || buffer.byteLength > 100 * 1024 * 1024) {
      throw new Error("A render video asset is empty or exceeds the 100 MB video limit.");
    }

    totalBytes += buffer.byteLength;
    if (totalBytes > 250 * 1024 * 1024) {
      throw new Error("The selected scene videos exceed the 250 MB total render asset limit.");
    }

    if (!matchesFileSignature(mimeType, buffer.subarray(0, 16))) {
      throw new Error("A render video asset no longer matches its stored media type.");
    }

    buffers[storageKey] = buffer;
  }

  return buffers;
}

async function loadAudioAssets(manifest: RenderManifest): Promise<Record<string, Buffer>> {
  const audioAssets = new Map<string, "audio/mpeg" | "audio/wav" | "audio/x-wav" | "audio/aac" | "audio/mp4">();

  for (const scene of manifest.scenes) {
    if (scene.audioAsset) {
      audioAssets.set(scene.audioAsset.storageKey, scene.audioAsset.mimeType);
    }
  }
  if (manifest.voiceoverTrack) {
    audioAssets.set(manifest.voiceoverTrack.storageKey, manifest.voiceoverTrack.mimeType);
  }

  if (audioAssets.size > 20) {
    throw new Error("A render may use no more than twenty distinct scene audio clips.");
  }

  const buffers: Record<string, Buffer> = Object.create(null) as Record<string, Buffer>;
  let totalBytes = 0;

  for (const [storageKey, mimeType] of audioAssets) {
    const filePath = resolve(mediaDirectory, storageKey);
    const pathFromRoot = relative(mediaDirectory, filePath);

    if (pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) {
      throw new Error("A render audio asset resolved outside the media storage directory.");
    }

    const buffer = await readFile(filePath);
    if (buffer.byteLength === 0 || buffer.byteLength > 50 * 1024 * 1024) {
      throw new Error("A render audio asset is empty or exceeds the 50 MB audio limit.");
    }

    totalBytes += buffer.byteLength;
    if (totalBytes > 150 * 1024 * 1024) {
      throw new Error("The selected scene audio clips exceed the 150 MB total render asset limit.");
    }

    if (!matchesFileSignature(mimeType, buffer.subarray(0, 16))) {
      throw new Error("A render audio asset no longer matches its stored media type.");
    }

    buffers[storageKey] = buffer;
  }

  return buffers;
}

const sleep = (milliseconds: number) =>
  new Promise<void>((resolvePromise) => setTimeout(resolvePromise, milliseconds));

let stopping = false;

async function claimNextJob(): Promise<ClaimedRenderJob | null> {
  const leaseCutoff = getRenderWorkerLeaseCutoff();
  const exhaustedJobs = await prisma.$queryRaw<Array<{ id: string; workerLeaseId: string | null }>>`
    WITH expired_jobs AS (
      SELECT "id", "workerLeaseId"
      FROM "RenderJob"
      WHERE
        "status" = 'RENDERING'::"RenderJobStatus"
        AND "updatedAt" < ${leaseCutoff}
        AND "attemptCount" >= ${RENDER_WORKER_MAX_ATTEMPTS}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "RenderJob" AS job
    SET
      "status" = 'FAILED'::"RenderJobStatus",
      "errorCode" = 'WORKER_LEASE_EXPIRED',
      "errorMessage" = 'The render worker stopped unexpectedly and the automatic retry limit was reached.',
      "finishedAt" = CURRENT_TIMESTAMP,
      "workerLeaseId" = NULL,
      "updatedAt" = CURRENT_TIMESTAMP
    FROM expired_jobs
    WHERE job."id" = expired_jobs."id"
    RETURNING job."id", expired_jobs."workerLeaseId" AS "workerLeaseId"
  `;

  for (const exhaustedJob of exhaustedJobs) {
    if (exhaustedJob.workerLeaseId) {
      const abandonedPath = resolve(
        outputDirectory,
        renderAttemptStorageKey(exhaustedJob.id, exhaustedJob.workerLeaseId),
      );
      await rm(abandonedPath, { force: true }).catch(() => undefined);
    }
    console.error("Render job " + exhaustedJob.id + " exhausted its worker recovery attempts.");
  }

  const leaseId = randomUUID();
  const jobs = await prisma.$queryRaw<ClaimedRenderJob[]>`
    WITH next_job AS (
      SELECT "id", "workerLeaseId" AS "previousLeaseId"
      FROM "RenderJob"
      WHERE
        (
          "status" = 'QUEUED'::"RenderJobStatus"
          AND "attemptCount" < ${RENDER_WORKER_MAX_ATTEMPTS}
        )
        OR
        (
          "status" = 'RENDERING'::"RenderJobStatus"
          AND "updatedAt" < ${leaseCutoff}
          AND "attemptCount" < ${RENDER_WORKER_MAX_ATTEMPTS}
        )
      ORDER BY "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE "RenderJob" AS job
    SET
      "status" = 'RENDERING'::"RenderJobStatus",
      "progress" = 0,
      "attemptCount" = job."attemptCount" + 1,
      "startedAt" = CURRENT_TIMESTAMP,
      "finishedAt" = NULL,
      "errorCode" = NULL,
      "errorMessage" = NULL,
      "workerLeaseId" = ${leaseId},
      "outputStorageKey" = NULL,
      "updatedAt" = CURRENT_TIMESTAMP
    FROM next_job
    WHERE job."id" = next_job."id"
    RETURNING
      job."id",
      job."manifest",
      job."workerLeaseId" AS "leaseId",
      next_job."previousLeaseId"
  `;

  const job = jobs[0] ?? null;
  if (job?.previousLeaseId) {
    const abandonedPath = resolve(
      outputDirectory,
      renderAttemptStorageKey(job.id, job.previousLeaseId),
    );
    await rm(abandonedPath, { force: true }).catch(() => undefined);
  }
  return job;
}

const RENDER_CANCELLATION_POLL_INTERVAL_MS = 1_000;

function startRenderWorkerHeartbeat(
  job: ClaimedRenderJob,
  abortController: AbortController,
): () => void {
  let updateInFlight = false;
  let cancellationCheckInFlight = false;

  const heartbeatTimer = setInterval(() => {
    if (updateInFlight || abortController.signal.aborted) return;
    updateInFlight = true;
    void prisma.renderJob.updateMany({
      where: { id: job.id, status: "RENDERING", workerLeaseId: job.leaseId },
      data: { updatedAt: new Date() },
    }).then((result) => {
      if (result.count === 0) {
        console.warn("Render job " + job.id + " no longer belongs to this worker lease.");
      }
    }).catch((error: unknown) => {
      console.error("Render worker heartbeat failed for " + job.id + ":", error);
    }).finally(() => {
      updateInFlight = false;
    });
  }, RENDER_WORKER_HEARTBEAT_INTERVAL_MS);

  // Keep cancellation responsive without making the regular lease heartbeat
  // unnecessarily chatty. The API marks the job CANCELLED; this worker then
  // aborts FFmpeg and stops generating additional frames.
  const cancellationTimer = setInterval(() => {
    if (cancellationCheckInFlight || abortController.signal.aborted) return;
    cancellationCheckInFlight = true;
    void prisma.renderJob.findUnique({
      where: { id: job.id },
      select: { status: true, workerLeaseId: true },
    }).then((current) => {
      if (current?.status === "CANCELLED" && current.workerLeaseId === job.leaseId) {
        const cancellation = new Error("Render cancelled by user.");
        cancellation.name = "AbortError";
        abortController.abort(cancellation);
      } else if (!current || current.workerLeaseId !== job.leaseId || current.status !== "RENDERING") {
        const leaseLost = new Error("Render worker lease is no longer active.");
        leaseLost.name = "AbortError";
        abortController.abort(leaseLost);
      }
    }).catch((error: unknown) => {
      console.error("Render cancellation check failed for " + job.id + ":", error);
    }).finally(() => {
      cancellationCheckInFlight = false;
    });
  }, RENDER_CANCELLATION_POLL_INTERVAL_MS);

  heartbeatTimer.unref();
  cancellationTimer.unref();
  return () => {
    clearInterval(heartbeatTimer);
    clearInterval(cancellationTimer);
  };
}

async function processJob(job: ClaimedRenderJob): Promise<void> {
  const outputKey = renderAttemptStorageKey(job.id, job.leaseId);
  const outputPath = resolve(outputDirectory, outputKey);
  let lastReportedProgress = -1;
  const abortController = new AbortController();
  const stopHeartbeat = startRenderWorkerHeartbeat(job, abortController);

  try {
    const manifest = renderManifestSchema.parse(job.manifest);
    const assetBuffers = await loadImageAssets(manifest);
    const videoAssetBuffers = await loadVideoAssets(manifest);
    const audioAssetBuffers = await loadAudioAssets(manifest);
    await mkdir(dirname(outputPath), { recursive: true });
    await rm(outputPath, { force: true });

    const voiceoverBuffer = manifest.voiceoverTrack
      ? audioAssetBuffers[manifest.voiceoverTrack.storageKey]
      : undefined;
    const alignedManifest = voiceoverBuffer
      ? await alignProjectVoiceoverLocally(manifest, voiceoverBuffer, {
          command: env.WHISPER_CPP_PATH,
          modelPath: env.WHISPER_MODEL_PATH,
          threads: env.WHISPER_THREADS,
          signal: abortController.signal,
        })
      : manifest;

    await renderVideo(alignedManifest, {
      outputPath,
      concurrency: env.RENDER_CONCURRENCY,
      assetBuffers,
      videoAssetBuffers,
      audioAssetBuffers,
      signal: abortController.signal,
      onProgress: async (completed, total) => {
        const progress = Math.min(99, Math.floor((completed / total) * 100));
        if (progress >= lastReportedProgress + 2) {
          lastReportedProgress = progress;
          await prisma.renderJob.updateMany({
            where: { id: job.id, status: "RENDERING", workerLeaseId: job.leaseId },
            data: { progress, updatedAt: new Date() },
          });
        }
      },
    });

    const completed = await prisma.renderJob.updateMany({
      where: { id: job.id, status: "RENDERING", workerLeaseId: job.leaseId },
      data: {
        status: "COMPLETED",
        progress: 100,
        outputStorageKey: outputKey,
        finishedAt: new Date(),
        errorCode: null,
        errorMessage: null,
        workerLeaseId: null,
      },
    });

    if (completed.count === 0) {
      await rm(outputPath, { force: true }).catch(() => undefined);
      await prisma.renderJob.updateMany({
        where: { id: job.id, status: "CANCELLED", workerLeaseId: job.leaseId },
        data: { workerLeaseId: null, updatedAt: new Date() },
      });
      console.warn("Discarded output for render job " + job.id + " because it was cancelled or its worker lease expired.");
      return;
    }

    console.info("Render job " + job.id + " completed: " + outputPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await rm(outputPath, { force: true }).catch(() => undefined);

    if (abortController.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      await prisma.renderJob.updateMany({
        where: { id: job.id, status: "CANCELLED", workerLeaseId: job.leaseId },
        data: { workerLeaseId: null, updatedAt: new Date() },
      });
      console.info("Render job " + job.id + " stopped after cancellation or lease loss.");
      return;
    }

    const failed = await prisma.renderJob.updateMany({
      where: { id: job.id, status: "RENDERING", workerLeaseId: job.leaseId },
      data: {
        status: "FAILED",
        errorCode: "RENDER_FAILED",
        errorMessage: message.slice(0, 4000),
        finishedAt: new Date(),
        workerLeaseId: null,
      },
    });

    if (failed.count === 0) {
      console.warn("Ignored failure from an expired worker lease for render job " + job.id + ".");
      return;
    }
    console.error("Render job " + job.id + " failed:", message);
  } finally {
    stopHeartbeat();
  }
}

async function runWorker() {
  await prisma.$connect();
  await mkdir(outputDirectory, { recursive: true });

  console.info("Anithium render worker started.");
  console.info("Output directory: " + outputDirectory);

  while (!stopping) {
    const job = await claimNextJob();

    if (!job) {
      await sleep(env.RENDER_POLL_INTERVAL_MS);
      continue;
    }

    console.info("Claimed render job " + job.id + ".");
    await processJob(job);
  }

  await prisma.$disconnect();
  console.info("Anithium render worker stopped.");
}

process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });

runWorker().catch(async (error: unknown) => {
  console.error("Render worker stopped unexpectedly:", error);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = 1;
});
