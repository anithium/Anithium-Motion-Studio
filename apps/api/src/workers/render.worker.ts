import { mkdir, rm } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { renderManifestSchema } from "@anithium/shared";
import { renderVideo } from "@anithium/renderer";
import { env } from "../config/env.js";
import { prisma } from "../infrastructure/database/prisma.js";

type ClaimedRenderJob = {
  id: string;
  manifest: unknown;
};

const outputDirectory = resolve(env.RENDER_OUTPUT_DIRECTORY);
const sleep = (milliseconds: number) =>
  new Promise<void>((resolvePromise) => setTimeout(resolvePromise, milliseconds));

let stopping = false;

async function claimNextJob(): Promise<ClaimedRenderJob | null> {
  const jobs = await prisma.$queryRaw<ClaimedRenderJob[]>`
    WITH next_job AS (
      SELECT "id"
      FROM "RenderJob"
      WHERE "status" = 'QUEUED'::"RenderJobStatus"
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
      "updatedAt" = CURRENT_TIMESTAMP
    FROM next_job
    WHERE job."id" = next_job."id"
    RETURNING job."id", job."manifest"
  `;

  return jobs[0] ?? null;
}

async function processJob(job: ClaimedRenderJob): Promise<void> {
  const outputKey = join("renders", job.id + ".mp4").replaceAll("\\", "/");
  const outputPath = resolve(outputDirectory, outputKey);
  let lastReportedProgress = -1;

  try {
    const manifest = renderManifestSchema.parse(job.manifest);
    await mkdir(dirname(outputPath), { recursive: true });

    await renderVideo(manifest, {
      outputPath,
      concurrency: env.RENDER_CONCURRENCY,
      onProgress: async (completed, total) => {
        const progress = Math.min(99, Math.floor((completed / total) * 100));
        if (progress >= lastReportedProgress + 2) {
          lastReportedProgress = progress;
          await prisma.renderJob.updateMany({
            where: { id: job.id, status: "RENDERING" },
            data: { progress },
          });
        }
      },
    });

    await prisma.renderJob.update({
      where: { id: job.id },
      data: {
        status: "COMPLETED",
        progress: 100,
        outputStorageKey: outputKey,
        finishedAt: new Date(),
        errorCode: null,
        errorMessage: null,
      },
    });

    console.info("Render job " + job.id + " completed: " + outputPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await rm(outputPath, { force: true }).catch(() => undefined);

    await prisma.renderJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        errorCode: "RENDER_FAILED",
        errorMessage: message.slice(0, 4000),
        finishedAt: new Date(),
      },
    });

    console.error("Render job " + job.id + " failed:", message);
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
