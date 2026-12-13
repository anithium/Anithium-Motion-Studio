import { renderManifestSchema } from "@anithium/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../errors/app-error.js";
import { prisma } from "../../infrastructure/database/prisma.js";

const renderJobSelect = {
  id: true,
  projectId: true,
  status: true,
  progress: true,
  outputStorageKey: true,
  errorCode: true,
  errorMessage: true,
  attemptCount: true,
  startedAt: true,
  finishedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RenderJobSelect;

export function fitSceneFrameDurations(sceneFrames: number[], requestedFrames: number): number[] {
  if (sceneFrames.length === 0) return [];
  const targetFrames = Math.max(sceneFrames.length, Math.floor(requestedFrames));
  const safeFrames = sceneFrames.map((frames) => Math.max(1, Math.floor(frames)));
  const total = safeFrames.reduce((sum, frames) => sum + frames, 0);
  const exact = safeFrames.map((frames) => (frames / total) * targetFrames);
  const fitted = exact.map((frames) => Math.max(1, Math.floor(frames)));
  let difference = targetFrames - fitted.reduce((sum, frames) => sum + frames, 0);

  if (difference > 0) {
    const remainders = exact
      .map((frames, index) => ({ index, remainder: frames - Math.floor(frames) }))
      .sort((left, right) => right.remainder - left.remainder);
    let cursor = 0;
    while (difference > 0) {
      const item = remainders[cursor % remainders.length];
      if (item) fitted[item.index] = (fitted[item.index] ?? 1) + 1;
      cursor += 1;
      difference -= 1;
    }
  } else {
    while (difference < 0) {
      const index = fitted
        .map((frames, itemIndex) => ({ frames, index: itemIndex }))
        .filter((item) => item.frames > 1)
        .sort((left, right) => right.frames - left.frames)[0]?.index;
      if (index === undefined) break;
      fitted[index] = (fitted[index] ?? 1) - 1;
      difference += 1;
    }
  }

  return fitted;
}

export async function createProjectRenderJob(projectId: string) {
  const activeJob = await prisma.renderJob.findFirst({
    where: { projectId, status: { in: ["QUEUED", "RENDERING"] } },
    select: { id: true },
  });
  if (activeJob) {
    throw new AppError(
      409,
      "RENDER_ALREADY_ACTIVE",
      "This project already has a render queued or in progress. Cancel it or wait for it to finish before starting another.",
    );
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: {
      assets: {
        where: {
          deletedAt: null,
          type: "AUDIO",
          originalName: { startsWith: "project-voiceover-" },
        },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { storageKey: true, mimeType: true, durationSeconds: true },
      },
      scenes: {
        orderBy: { position: "asc" },
        include: {
          assets: {
            where: { asset: { deletedAt: null, type: { in: ["IMAGE", "VIDEO", "AUDIO"] } } },
            orderBy: { position: "asc" },
            include: {
              asset: { select: { storageKey: true, mimeType: true, type: true } },
            },
          },
        },
      },
    },
  });

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  if (project.scenes.length === 0) {
    throw new AppError(422, "PROJECT_HAS_NO_SCENES", "Add at least one scene before rendering this project.");
  }

  const projectVoiceover = project.assets[0];
  const originalFrames = project.scenes.map((scene) => Math.max(1, Math.round(scene.durationSeconds * project.fps)));
  let sceneFrames = originalFrames;

  if (projectVoiceover?.durationSeconds) {
    // Before local word alignment runs, distribute the master track by spoken
    // word count rather than arbitrary editor durations.
    const narrationWeights = project.scenes.map((scene, index) => {
      const wordCount = scene.narration.trim().split(/\s+/).filter(Boolean).length;
      return wordCount > 0 ? wordCount : (originalFrames[index] ?? 1);
    });
    const requestedFrames = Math.round(projectVoiceover.durationSeconds * project.fps);
    if (requestedFrames > project.fps * 180) {
      throw new AppError(422, "VOICEOVER_TOO_LONG", "The project voiceover exceeds the three-minute render limit. Shorten the script before rendering.");
    }
    sceneFrames = fitSceneFrameDurations(narrationWeights, requestedFrames);
  }

  const scenes = project.scenes.map((scene, sceneIndex) => {
    const backgroundAsset = scene.assets.find(({ asset }) => asset.type === "IMAGE" || asset.type === "VIDEO");
    const audioAsset = projectVoiceover ? undefined : scene.assets.find(({ asset }) => asset.type === "AUDIO");

    return {
    id: scene.id,
    visualType: scene.visualType,
    kicker: scene.kicker ?? "TECH / EXPLAINED",
    headline: scene.headline?.trim() || scene.title,
    ...(scene.body || scene.visualBrief
      ? { body: (scene.body ?? scene.visualBrief ?? "").slice(0, 240) }
      : {}),
    ...(scene.narration.trim() ? { narration: scene.narration } : {}),
    durationFrames: sceneFrames[sceneIndex] ?? Math.max(1, Math.round(scene.durationSeconds * project.fps)),
    ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
    ...(backgroundAsset?.asset.type === "IMAGE" ? {
      imageAsset: {
        storageKey: backgroundAsset.asset.storageKey,
        mimeType: backgroundAsset.asset.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
      },
    } : {}),
    ...(backgroundAsset?.asset.type === "VIDEO" ? {
      videoAsset: {
        storageKey: backgroundAsset.asset.storageKey,
        mimeType: backgroundAsset.asset.mimeType as "video/mp4" | "video/webm",
      },
    } : {}),
    ...(audioAsset ? {
      audioAsset: {
        storageKey: audioAsset.asset.storageKey,
        mimeType: audioAsset.asset.mimeType as "audio/mpeg" | "audio/wav" | "audio/x-wav" | "audio/aac" | "audio/mp4",
      },
    } : {}),
  };
  });

  const parsedManifest = renderManifestSchema.safeParse({
    version: 1,
    width: project.width,
    height: project.height,
    fps: project.fps,
    ...(projectVoiceover ? {
      voiceoverTrack: {
        storageKey: projectVoiceover.storageKey,
        mimeType: projectVoiceover.mimeType as "audio/wav" | "audio/x-wav",
        ...(projectVoiceover.durationSeconds ? { durationSeconds: projectVoiceover.durationSeconds } : {}),
      },
    } : {}),
    scenes,
  });

  if (!parsedManifest.success) {
    throw new AppError(
      422,
      "RENDER_MANIFEST_INVALID",
      "This project cannot be rendered with its current settings.",
      parsedManifest.error.flatten(),
    );
  }

  return prisma.renderJob.create({
    data: {
      projectId: project.id,
      manifest: parsedManifest.data as Prisma.InputJsonValue,
    },
    select: renderJobSelect,
  });
}

export async function listProjectRenderJobs(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  return prisma.renderJob.findMany({
    where: { projectId },
    select: renderJobSelect,
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

export async function getRenderJob(renderJobId: string) {
  const job = await prisma.renderJob.findUnique({
    where: { id: renderJobId },
    select: {
      ...renderJobSelect,
      project: { select: { id: true, title: true } },
    },
  });

  if (!job) {
    throw new AppError(404, "RENDER_JOB_NOT_FOUND", "The requested render job was not found.");
  }

  return job;
}

export async function cancelRenderJob(renderJobId: string) {
  const cancelled = await prisma.renderJob.updateMany({
    where: {
      id: renderJobId,
      status: { in: ["QUEUED", "RENDERING"] },
    },
    data: {
      status: "CANCELLED",
      errorCode: "RENDER_CANCELLED",
      errorMessage: "Cancelled by user.",
      finishedAt: new Date(),
      outputStorageKey: null,
      // Keep the active worker lease until that worker observes cancellation
      // and terminates FFmpeg. Queued jobs have no lease to retain.
    },
  });

  if (cancelled.count === 0) {
    const current = await prisma.renderJob.findUnique({
      where: { id: renderJobId },
      select: { id: true, status: true },
    });
    if (!current) {
      throw new AppError(404, "RENDER_JOB_NOT_FOUND", "The requested render job was not found.");
    }
    throw new AppError(
      409,
      "RENDER_NOT_CANCELLABLE",
      current.status === "CANCELLED"
        ? "This render has already been cancelled."
        : "Only queued or currently rendering jobs can be cancelled.",
    );
  }

  return prisma.renderJob.findUniqueOrThrow({
    where: { id: renderJobId },
    select: renderJobSelect,
  });
}
