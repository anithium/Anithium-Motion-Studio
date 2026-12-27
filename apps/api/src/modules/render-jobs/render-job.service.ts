import { projectVoiceoverAlignmentSchema, renderManifestSchema } from "@anithium/shared";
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
      "This project already has a render queued or in progress. Wait for it to finish before starting another.",
    );
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: {
      assets: {
        where: {
          deletedAt: null,
          type: "AUDIO",
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, originalName: true, storageKey: true, mimeType: true, durationSeconds: true, metadata: true },
      },
      scenes: {
        orderBy: { position: "asc" },
        include: {
          assets: {
            where: { asset: { deletedAt: null, type: { in: ["IMAGE", "VIDEO", "AUDIO"] } } },
            orderBy: { position: "asc" },
            include: {
              asset: { select: { id: true, storageKey: true, mimeType: true, type: true } },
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

  const projectVoiceover = project.assets.find((asset) => asset.originalName.startsWith("project-voiceover-"));
  const voiceoverMetadata = projectVoiceover?.metadata;
  const alignmentCandidate = voiceoverMetadata && typeof voiceoverMetadata === "object" && !Array.isArray(voiceoverMetadata)
    ? (voiceoverMetadata as Record<string, unknown>).alignment
    : undefined;
  const parsedVoiceoverAlignment = projectVoiceoverAlignmentSchema.safeParse(alignmentCandidate);
  const candidateAlignment = parsedVoiceoverAlignment.success ? parsedVoiceoverAlignment.data : null;
  const hasCompleteVoiceoverAlignment = Boolean(
    candidateAlignment &&
    candidateAlignment.fps === project.fps &&
    candidateAlignment.scenes.length === project.scenes.length &&
    candidateAlignment.scenes.every((alignedScene, index) =>
      alignedScene.sceneId === project.scenes[index]!.id &&
      (!project.scenes[index]!.narration.trim() || alignedScene.captionSegments.length > 0),
    ),
  );
  const voiceoverAlignment = hasCompleteVoiceoverAlignment ? candidateAlignment : null;
  const alignedScenesById = voiceoverAlignment
    ? new Map(voiceoverAlignment.scenes.map((scene) => [scene.sceneId, scene]))
    : null;
  const backgroundMusic = project.backgroundMusicAssetId
    ? project.assets.find((asset) => asset.id === project.backgroundMusicAssetId)
    : undefined;
  if (project.backgroundMusicAssetId && !backgroundMusic) {
    throw new AppError(422, "BACKGROUND_MUSIC_NOT_FOUND", "The selected background music is no longer available. Choose another audio asset.");
  }
  const configuredAudioLayers = Array.isArray(project.audioLayers)
    ? project.audioLayers as Array<{
        id: string;
        assetId: string;
        kind: "SFX" | "AMBIENCE";
        startSeconds: number;
        durationSeconds: number;
        volume: number;
        fadeInSeconds: number;
        fadeOutSeconds: number;
      }>
    : [];
  const audioLayers = configuredAudioLayers.map((layer) => {
    const asset = project.assets.find((candidate) => candidate.id === layer.assetId);
    if (!asset) {
      throw new AppError(422, "AUDIO_LAYER_ASSET_NOT_FOUND", "A sound-effect asset is no longer available. Replace or remove that audio layer.");
    }
    return {
      id: layer.id,
      storageKey: asset.storageKey,
      mimeType: asset.mimeType as "audio/mpeg" | "audio/wav" | "audio/x-wav" | "audio/aac" | "audio/mp4",
      kind: layer.kind,
      startSeconds: layer.startSeconds,
      durationSeconds: layer.durationSeconds,
      volume: layer.volume,
      fadeInSeconds: layer.fadeInSeconds,
      fadeOutSeconds: layer.fadeOutSeconds,
    };
  });
  const originalFrames = project.scenes.map((scene) => Math.max(1, Math.round(scene.durationSeconds * project.fps)));
  let sceneFrames = originalFrames;

  if (voiceoverAlignment) {
    sceneFrames = voiceoverAlignment.scenes.map((scene) => scene.durationFrames);
  } else if (projectVoiceover?.durationSeconds) {
    // Legacy voiceovers without saved word timing are aligned by the render worker.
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
    const configuredVisualLayers = Array.isArray(scene.visualLayers)
      ? scene.visualLayers as Array<{
          id: string;
          assetId: string;
          role: "STICKER" | "ICON" | "OVERLAY";
          x: number;
          y: number;
          width: number;
          height: number;
          rotation: number;
          opacity: number;
          startSeconds: number;
          durationSeconds: number;
          entrance: "NONE" | "FADE" | "POP" | "SCALE_IN" | "SLIDE_UP" | "SLIDE_LEFT" | "ROTATE_IN";
          loop: "NONE" | "FLOAT" | "PULSE" | "ORBIT";
          exit: "NONE" | "FADE" | "SCALE_OUT" | "SLIDE_DOWN";
        }>
      : [];
    const visualLayerAssetIds = new Set(configuredVisualLayers.map((layer) => layer.assetId));
    const backgroundAsset = scene.assets.find(({ asset, assetId }) =>
      (asset.type === "IMAGE" || asset.type === "VIDEO") && !visualLayerAssetIds.has(assetId),
    );
    const audioAsset = projectVoiceover ? undefined : scene.assets.find(({ asset }) => asset.type === "AUDIO");
    const visualLayers = configuredVisualLayers.map((layer) => {
      const assignment = scene.assets.find(({ asset, assetId }) =>
        assetId === layer.assetId && asset.type === "IMAGE",
      );
      if (!assignment) {
        throw new AppError(
          422,
          "VISUAL_LAYER_ASSET_NOT_FOUND",
          "A scene visual layer no longer references an available image. Replace or remove that layer before rendering.",
        );
      }
      return {
        id: layer.id,
        storageKey: assignment.asset.storageKey,
        mimeType: assignment.asset.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
        role: layer.role,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        rotation: layer.rotation,
        opacity: layer.opacity,
        startSeconds: layer.startSeconds,
        durationSeconds: layer.durationSeconds,
        entrance: layer.entrance,
        loop: layer.loop,
        exit: layer.exit,
      };
    });

    return {
    id: scene.id,
    visualType: scene.visualType,
    kicker: scene.kicker ?? "TECH / EXPLAINED",
    headline: scene.headline?.trim() || scene.title,
    ...(scene.body || scene.visualBrief
      ? { body: (scene.body ?? scene.visualBrief ?? "").slice(0, 240) }
      : {}),
    ...(scene.narration.trim() ? { narration: scene.narration } : {}),
    ...(scene.visualBrief ? { visualDirection: scene.visualBrief } : {}),
    durationFrames: sceneFrames[sceneIndex] ?? Math.max(1, Math.round(scene.durationSeconds * project.fps)),
    ...(alignedScenesById?.get(scene.id) ? {
      captionSegments: alignedScenesById.get(scene.id)!.captionSegments,
    } : {}),
    ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
    ...(visualLayers.length > 0 ? { visualLayers } : {}),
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
    visualTemplate: project.visualTemplate,
    ...(projectVoiceover ? {
      voiceoverTrack: {
        storageKey: projectVoiceover.storageKey,
        mimeType: projectVoiceover.mimeType as "audio/wav" | "audio/x-wav",
        ...(projectVoiceover.durationSeconds ? { durationSeconds: projectVoiceover.durationSeconds } : {}),
      },
    } : {}),
    ...(backgroundMusic ? {
      musicTrack: {
        storageKey: backgroundMusic.storageKey,
        mimeType: backgroundMusic.mimeType as "audio/mpeg" | "audio/wav" | "audio/x-wav" | "audio/aac" | "audio/mp4",
        volume: project.backgroundMusicVolume,
        fadeInSeconds: project.backgroundMusicFadeInSeconds,
        fadeOutSeconds: project.backgroundMusicFadeOutSeconds,
      },
    } : {}),
    ...(audioLayers.length > 0 ? { audioLayers } : {}),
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
