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

export async function createProjectRenderJob(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: {
      scenes: {
        orderBy: { position: "asc" },
        include: {
          assets: {
            where: { asset: { deletedAt: null, type: { in: ["IMAGE", "VIDEO"] } } },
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

  const scenes = project.scenes.map((scene) => ({
    id: scene.id,
    visualType: scene.visualType,
    kicker: scene.kicker ?? "ANITHIUM / MOTION STUDIO",
    headline: scene.headline?.trim() || scene.title,
    ...(scene.body || scene.visualBrief
      ? { body: (scene.body ?? scene.visualBrief ?? "").slice(0, 240) }
      : {}),
    durationFrames: Math.max(1, Math.round(scene.durationSeconds * project.fps)),
    ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
    ...(scene.assets[0]?.asset.type === "IMAGE" ? {
      imageAsset: {
        storageKey: scene.assets[0].asset.storageKey,
        mimeType: scene.assets[0].asset.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
      },
    } : {}),
    ...(scene.assets[0]?.asset.type === "VIDEO" ? {
      videoAsset: {
        storageKey: scene.assets[0].asset.storageKey,
        mimeType: scene.assets[0].asset.mimeType as "video/mp4" | "video/webm",
      },
    } : {}),
  }));

  const parsedManifest = renderManifestSchema.safeParse({
    version: 1,
    width: project.width,
    height: project.height,
    fps: project.fps,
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
