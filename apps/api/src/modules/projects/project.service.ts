import type {
  CreateProjectInput,
  ListProjectsQuery,
  ProjectAspectRatio,
  ProjectSceneInput,
  UpdateProjectInput,
} from "@anithium/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../errors/app-error.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import { removeStoredAssetFiles } from "../assets/asset-storage.service.js";
import { removeRenderOutputFiles } from "../render-jobs/render-output-storage.js";
import { renderAttemptStorageKey } from "../../workers/render-worker-lease.js";

const projectListInclude = {
  _count: {
    select: { scenes: true, assets: true, renderJobs: true },
  },
};

const projectInclude = {
  scenes: {
    orderBy: { position: "asc" as const },
    include: {
      assets: {
        where: { asset: { deletedAt: null } },
        orderBy: { position: "asc" as const },
        include: {
          asset: {
            select: {
              id: true,
              type: true,
              originalName: true,
              mimeType: true,
              width: true,
              height: true,
            },
          },
        },
      },
    },
  },
  _count: {
    select: { scenes: true, assets: true, renderJobs: true },
  },
};

function getCanvasSize(aspectRatio: ProjectAspectRatio) {
  const dimensions: Record<ProjectAspectRatio, { width: number; height: number }> = {
    "9:16": { width: 1080, height: 1920 },
    "16:9": { width: 1920, height: 1080 },
    "1:1": { width: 1080, height: 1080 },
  };

  return dimensions[aspectRatio];
}

function sceneCreateData(scenes: ProjectSceneInput[]) {
  return scenes.map((scene, position) => ({
    position,
    title: scene.title,
    narration: scene.narration,
    visualType: scene.visualType,
    durationSeconds: scene.durationSeconds,
    ...(scene.headline === undefined ? {} : { headline: scene.headline }),
    ...(scene.body === undefined ? {} : { body: scene.body }),
    ...(scene.kicker === undefined ? {} : { kicker: scene.kicker }),
    ...(scene.visualBrief === undefined ? {} : { visualBrief: scene.visualBrief }),
    ...(scene.accentColor === undefined ? {} : { accentColor: scene.accentColor }),
    visualLayers: scene.visualLayers as Prisma.InputJsonValue,
    ...(scene.assetIds.length === 0 ? {} : {
      assets: {
        create: scene.assetIds.map((assetId, assetPosition) => ({
          position: assetPosition,
          asset: { connect: { id: assetId } },
        })),
      },
    }),
  }));
}

function toSnapshot(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function listProjects(query: ListProjectsQuery) {
  const archivedOnly = query.status === "ARCHIVED";
  const where: Prisma.ProjectWhereInput = {
    archivedAt: archivedOnly ? { not: null } : null,
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.q === undefined
      ? {}
      : { title: { contains: query.q, mode: "insensitive" } }),
  };

  const skip = (query.page - 1) * query.pageSize;
  const [items, total] = await prisma.$transaction([
    prisma.project.findMany({
      where,
      include: projectListInclude,
      orderBy: { updatedAt: "desc" },
      skip,
      take: query.pageSize,
    }),
    prisma.project.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    },
  };
}

export async function getProject(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: {
      ...projectInclude,
      versions: {
        select: { version: true, createdAt: true },
        orderBy: { version: "desc" },
        take: 10,
      },
    },
  });

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  return project;
}

export async function createProject(input: CreateProjectInput) {
  if (input.scenes.some((scene) => scene.assetIds.length > 0)) {
    throw new AppError(422, "SCENE_ASSETS_REQUIRE_EXISTING_PROJECT", "Create the project first, then attach assets from its media library.");
  }

  const canvas = getCanvasSize(input.aspectRatio);

  return prisma.$transaction(async (transaction) => {
    const project = await transaction.project.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        aspectRatio: input.aspectRatio,
        visualTemplate: input.visualTemplate,
        width: canvas.width,
        height: canvas.height,
        scenes: { create: sceneCreateData(input.scenes) },
      },
      include: projectInclude,
    });

    await transaction.projectVersion.create({
      data: {
        projectId: project.id,
        version: 1,
        snapshot: toSnapshot(project),
      },
    });

    return project;
  });
}

export async function updateProject(projectId: string, input: UpdateProjectInput) {
  return prisma.$transaction(async (transaction) => {
    const lockedProject = await transaction.$queryRaw<Array<{ id: string; backgroundMusicAssetId: string | null; audioLayers: Prisma.JsonValue }>>`
      SELECT "id", "backgroundMusicAssetId", "audioLayers"
      FROM "Project"
      WHERE "id" = ${projectId} AND "archivedAt" IS NULL
      FOR UPDATE
    `;

    if (lockedProject.length === 0) {
      throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
    }

    const latestVersion = await transaction.projectVersion.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    if (input.expectedVersion !== undefined && latestVersion?.version !== input.expectedVersion) {
      throw new AppError(
        409,
        "PROJECT_VERSION_CONFLICT",
        "This project changed after you opened it. Refresh the project and apply your changes again.",
        { expectedVersion: input.expectedVersion, currentVersion: latestVersion?.version ?? 0 },
      );
    }

    if (input.scenes !== undefined) {
      const activeMusicAssetId = input.backgroundMusicAssetId === undefined
        ? lockedProject[0]?.backgroundMusicAssetId ?? null
        : input.backgroundMusicAssetId;
      if (activeMusicAssetId && input.scenes.some((scene) => scene.assetIds.includes(activeMusicAssetId))) {
        throw new AppError(
          400,
          "BACKGROUND_MUSIC_ASSET_IN_USE",
          "The background music track must remain separate from scene audio. Choose another scene audio asset or clear the music track first.",
        );
      }

      const currentNarrationRows = await transaction.scene.findMany({
        where: { projectId },
        orderBy: { position: "asc" },
        select: { narration: true },
      });
      const currentNarration = currentNarrationRows
        .map((scene) => scene.narration.trim())
        .filter(Boolean)
        .join("\n\n");
      const nextNarration = input.scenes
        .map((scene) => scene.narration.trim())
        .filter(Boolean)
        .join("\n\n");

      // Do not spend another TTS request on title, layout or visual-only changes.
      if (currentNarration !== nextNarration) {
        await transaction.mediaAsset.updateMany({
          where: {
            projectId,
            type: "AUDIO",
            deletedAt: null,
            originalName: { startsWith: "project-voiceover-" },
          },
          data: { deletedAt: new Date() },
        });
      }

      const invalidLayerAssignments = input.scenes.some((scene) =>
        scene.visualLayers.some((layer) => !scene.assetIds.includes(layer.assetId)),
      );
      if (invalidLayerAssignments) {
        throw new AppError(
          400,
          "VISUAL_LAYER_ASSET_NOT_ASSIGNED",
          "Every visual layer must reference an image asset assigned to the same scene.",
        );
      }

      const requestedAssetIds = [...new Set(input.scenes.flatMap((scene) => scene.assetIds))];

      if (requestedAssetIds.length > 0) {
        const ownedAssets = await transaction.mediaAsset.findMany({
          where: {
            id: { in: requestedAssetIds },
            projectId,
            deletedAt: null,
            type: { in: ["IMAGE", "VIDEO", "AUDIO"] },
          },
          select: { id: true, type: true },
        });

        if (ownedAssets.length !== requestedAssetIds.length) {
          throw new AppError(
            400,
            "SCENE_ASSET_INVALID",
            "Every scene asset must be an active image, video or audio asset belonging to this project.",
          );
        }

        const assetTypesById = new Map(ownedAssets.map((asset) => [asset.id, asset.type]));
        const hasInvalidSceneAssets = input.scenes.some((scene) => {
          const layerAssetIds = new Set(scene.visualLayers.map((layer) => layer.assetId));
          const layerAssetsAreAssignedImages = scene.visualLayers.every((layer) =>
            scene.assetIds.includes(layer.assetId) && assetTypesById.get(layer.assetId) === "IMAGE",
          );
          const types = scene.assetIds.map((assetId) => assetTypesById.get(assetId));
          const backgroundCount = scene.assetIds.filter((assetId) =>
            !layerAssetIds.has(assetId) &&
            (assetTypesById.get(assetId) === "IMAGE" || assetTypesById.get(assetId) === "VIDEO"),
          ).length;
          const audioCount = types.filter((type) => type === "AUDIO").length;
          return !layerAssetsAreAssignedImages || backgroundCount > 1 || audioCount > 1 || types.some((type) => type === undefined);
        });

        if (hasInvalidSceneAssets) {
          throw new AppError(
            400,
            "SCENE_ASSET_LIMIT",
            "A scene can use one background image or video, up to five image-based visual layers and one audio track. Each visual layer must reference an assigned image from this project.",
          );
        }
      }
    }

    if (input.backgroundMusicAssetId !== undefined && input.backgroundMusicAssetId !== null) {
      const musicAsset = await transaction.mediaAsset.findFirst({
        where: {
          id: input.backgroundMusicAssetId,
          projectId,
          deletedAt: null,
          type: "AUDIO",
          NOT: { originalName: { startsWith: "project-voiceover-" } },
        },
        select: { id: true },
      });
      if (!musicAsset) {
        throw new AppError(
          400,
          "BACKGROUND_MUSIC_ASSET_INVALID",
          "Choose an active audio asset from this project's media library for background music.",
        );
      }
      const isAlreadySceneAudio = await transaction.sceneAsset.count({
        where: { assetId: musicAsset.id },
      });
      if (isAlreadySceneAudio > 0) {
        throw new AppError(
          400,
          "BACKGROUND_MUSIC_ASSET_IN_USE",
          "Choose a separate audio asset for background music. Scene voiceovers cannot also be used as the music bed.",
        );
      }
    }

    const activeBackgroundMusicAssetId = input.backgroundMusicAssetId === undefined
      ? lockedProject[0]?.backgroundMusicAssetId ?? null
      : input.backgroundMusicAssetId;
    const persistedAudioLayers = Array.isArray(lockedProject[0]?.audioLayers)
      ? lockedProject[0].audioLayers as Array<{ id?: string; assetId?: string }>
      : [];
    const requestedAudioLayers = input.audioLayers ?? persistedAudioLayers;
    const requestedLayerAssetIds = [...new Set(requestedAudioLayers
      .map((layer) => layer.assetId)
      .filter((assetId): assetId is string => typeof assetId === "string"))];

    if (requestedLayerAssetIds.length > 0) {
      const layerAssets = await transaction.mediaAsset.findMany({
        where: {
          id: { in: requestedLayerAssetIds },
          projectId,
          deletedAt: null,
          type: "AUDIO",
          NOT: { originalName: { startsWith: "project-voiceover-" } },
        },
        select: { id: true },
      });
      if (layerAssets.length !== requestedLayerAssetIds.length) {
        throw new AppError(
          400,
          "AUDIO_LAYER_ASSET_INVALID",
          "Every sound-effect or ambience layer must use an active audio asset from this project.",
        );
      }
    }

    const sceneAudioAssetIds = input.scenes
      ? input.scenes.flatMap((scene) => scene.assetIds)
      : (await transaction.sceneAsset.findMany({
          where: { scene: { projectId } },
          select: { assetId: true },
        })).map((assignment) => assignment.assetId);
    const reservedAudioAssetIds = new Set(sceneAudioAssetIds);
    if (activeBackgroundMusicAssetId) reservedAudioAssetIds.add(activeBackgroundMusicAssetId);
    if (requestedLayerAssetIds.some((assetId) => reservedAudioAssetIds.has(assetId))) {
      throw new AppError(
        400,
        "AUDIO_LAYER_ASSET_IN_USE",
        "A sound-effect layer must use a separate audio asset, not the background music or a scene audio asset.",
      );
    }

    const projectData: Prisma.ProjectUpdateInput = {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.aspectRatio === undefined ? {} : {
        aspectRatio: input.aspectRatio,
        ...getCanvasSize(input.aspectRatio),
      }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.visualTemplate === undefined ? {} : { visualTemplate: input.visualTemplate }),
      ...(input.backgroundMusicAssetId === undefined ? {} : { backgroundMusicAssetId: input.backgroundMusicAssetId }),
      ...(input.backgroundMusicVolume === undefined ? {} : { backgroundMusicVolume: input.backgroundMusicVolume }),
      ...(input.backgroundMusicFadeInSeconds === undefined ? {} : { backgroundMusicFadeInSeconds: input.backgroundMusicFadeInSeconds }),
      ...(input.backgroundMusicFadeOutSeconds === undefined ? {} : { backgroundMusicFadeOutSeconds: input.backgroundMusicFadeOutSeconds }),
      ...(input.audioLayers === undefined ? {} : { audioLayers: input.audioLayers as Prisma.InputJsonValue }),
      ...(input.scenes === undefined
        ? {}
        : { scenes: { deleteMany: {}, create: sceneCreateData(input.scenes) } }),
    };

    const updated = await transaction.project.update({
      where: { id: projectId },
      data: projectData,
      include: projectInclude,
    });

    await transaction.projectVersion.create({
      data: {
        projectId,
        version: (latestVersion?.version ?? 0) + 1,
        snapshot: toSnapshot(updated),
      },
    });

    return updated;
  });
}

/** Permanently remove a project and every database/file artifact it owns. */
export async function permanentlyDeleteProject(projectId: string) {
  const deletion = await prisma.$transaction(async (transaction) => {
    const lockedProject = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Project"
      WHERE "id" = ${projectId}
      FOR UPDATE
    `;

    if (lockedProject.length === 0) {
      throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
    }

    const assets = await transaction.mediaAsset.findMany({
      where: { projectId },
      select: { storageKey: true },
    });
    const renderJobs = await transaction.renderJob.findMany({
      where: { projectId },
      select: { id: true, outputStorageKey: true, workerLeaseId: true },
    });

    // MediaAsset.projectId uses SetNull, so delete these rows explicitly.
    // SceneAsset rows cascade from both assets and scenes.
    await transaction.mediaAsset.deleteMany({ where: { projectId } });

    // Project deletion cascades scenes, immutable versions, render jobs and their relations.
    await transaction.project.delete({ where: { id: projectId } });

    const renderStorageKeys = renderJobs
      .map((job) => job.outputStorageKey ?? (
        job.workerLeaseId ? renderAttemptStorageKey(job.id, job.workerLeaseId) : null
      ))
      .filter((key): key is string => Boolean(key));

    return {
      assetStorageKeys: assets.map((asset) => asset.storageKey),
      renderStorageKeys,
      deletedAssets: assets.length,
      deletedRenderJobs: renderJobs.length,
    };
  });

  const [assetCleanupFailures, renderCleanupFailures] = await Promise.all([
    removeStoredAssetFiles(deletion.assetStorageKeys),
    removeRenderOutputFiles(deletion.renderStorageKeys),
  ]);
  const cleanupFailures = assetCleanupFailures.length + renderCleanupFailures.length;

  return {
    projectId,
    deletedAssets: deletion.deletedAssets,
    deletedRenderJobs: deletion.deletedRenderJobs,
    cleanupFailures,
  };
}

export async function archiveProject(projectId: string) {
  return prisma.$transaction(async (transaction) => {
    const lockedProject = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Project"
      WHERE "id" = ${projectId} AND "archivedAt" IS NULL
      FOR UPDATE
    `;

    if (lockedProject.length === 0) {
      throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
    }

    const archived = await transaction.project.update({
      where: { id: projectId },
      data: {
        status: "ARCHIVED",
        archivedAt: new Date(),
      },
      include: projectInclude,
    });

    const latestVersion = await transaction.projectVersion.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    await transaction.projectVersion.create({
      data: {
        projectId,
        version: (latestVersion?.version ?? 0) + 1,
        snapshot: toSnapshot(archived),
      },
    });

    return archived;
  });
}
