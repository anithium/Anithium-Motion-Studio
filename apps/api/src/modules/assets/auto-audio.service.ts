import { randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { projectAudioLayerInputSchema, type ProjectAspectRatio } from "@anithium/shared";
import { prisma } from "../../infrastructure/database/prisma.js";
import { AppError } from "../../errors/app-error.js";
import { createProjectAssetFromBuffer, removeStoredAssetFiles } from "./asset-storage.service.js";
import { planAutomaticSfx, type AudioPlannerScene } from "./auto-audio-planner.js";
import { createProceduralSfx, type SfxCueKind } from "./procedural-sfx.js";
import { generateProjectMusic } from "./lyria-music-generation.js";

const MAX_AUDIO_LAYERS = 12;
const AUTO_SFX_PROVIDER = "ANITHIUM SFX Engine";

type ExistingAudioLayer = {
  id: string;
  assetId: string;
  kind: "SFX" | "AMBIENCE";
  startSeconds: number;
  durationSeconds: number;
  volume: number;
  fadeInSeconds: number;
  fadeOutSeconds: number;
};

type ProjectAudioScene = {
  id: string;
  title: string;
  headline: string | null;
  narration: string;
  visualType: string;
  visualBrief: string | null;
  durationSeconds: number;
};

type NewAudioAsset = {
  assetId: string;
  storageKey: string;
  originalName: string;
  layer?: ExistingAudioLayer;
};

function readLayers(value: unknown): ExistingAudioLayer[] {
  if (!Array.isArray(value)) return [];
  return value.filter((layer): layer is ExistingAudioLayer =>
    typeof layer === "object" && layer !== null &&
    typeof (layer as Record<string, unknown>).id === "string" &&
    typeof (layer as Record<string, unknown>).assetId === "string" &&
    ((layer as Record<string, unknown>).kind === "SFX" || (layer as Record<string, unknown>).kind === "AMBIENCE") &&
    typeof (layer as Record<string, unknown>).startSeconds === "number" &&
    typeof (layer as Record<string, unknown>).durationSeconds === "number" &&
    typeof (layer as Record<string, unknown>).volume === "number" &&
    typeof (layer as Record<string, unknown>).fadeInSeconds === "number" &&
    typeof (layer as Record<string, unknown>).fadeOutSeconds === "number",
  );
}

function sourceMetadata(assetMetadata: unknown): Record<string, unknown> | null {
  if (typeof assetMetadata !== "object" || assetMetadata === null || Array.isArray(assetMetadata)) return null;
  const source = (assetMetadata as Record<string, unknown>).source;
  return typeof source === "object" && source !== null && !Array.isArray(source)
    ? source as Record<string, unknown>
    : null;
}

function deleteUnattachedAssets(assetIds: string[]) {
  return Promise.all(assetIds.map(async (assetId) => {
    const asset = await prisma.mediaAsset.findFirst({
      where: { id: assetId },
      select: { id: true, storageKey: true },
    });
    if (!asset) return;
    const assignmentCount = await prisma.sceneAsset.count({ where: { assetId } });
    if (assignmentCount > 0) return;
    await prisma.mediaAsset.deleteMany({ where: { id: assetId } });
    await removeStoredAssetFiles([asset.storageKey]);
  }));
}

function buildTimeline(scenes: ProjectAudioScene[]): AudioPlannerScene[] {
  let cursor = 0;
  return scenes.map((scene) => {
    const planned = { ...scene, startSeconds: cursor };
    cursor += scene.durationSeconds;
    return planned;
  });
}

function inferMotionIntensity(scenes: ProjectAudioScene[]): "CALM" | "DYNAMIC" | "HIGH_ENERGY" {
  const briefs = scenes.map((scene) => scene.visualBrief ?? "").join(" ").toUpperCase();
  if (briefs.includes("HIGH_ENERGY")) return "HIGH_ENERGY";
  if (briefs.includes("CALM")) return "CALM";
  return "DYNAMIC";
}

function safeSfxFilename(kind: SfxCueKind, sequence: number): string {
  return "auto-sfx-" + kind.toLowerCase() + "-" + String(sequence + 1).padStart(2, "0") + "-" +
    randomUUID().slice(0, 8) + ".wav";
}

async function saveProjectVersion(transaction: Prisma.TransactionClient, projectId: string) {
  const snapshotProject = await transaction.project.findUniqueOrThrow({
    where: { id: projectId },
    include: {
      scenes: {
        orderBy: { position: "asc" },
        include: {
          assets: {
            where: { asset: { deletedAt: null } },
            orderBy: { position: "asc" },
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
      assets: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          type: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
      },
      _count: { select: { scenes: true, assets: true, renderJobs: true } },
    },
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
      snapshot: JSON.parse(JSON.stringify(snapshotProject)) as Prisma.InputJsonValue,
    },
  });
}

export async function autoGenerateProjectAudio(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: {
      id: true,
      title: true,
      backgroundMusicAssetId: true,
      backgroundMusicVolume: true,
      audioLayers: true,
      scenes: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          title: true,
          headline: true,
          narration: true,
          visualType: true,
          visualBrief: true,
          durationSeconds: true,
        },
      },
      assets: {
        where: { deletedAt: null, type: "AUDIO" },
        select: { id: true, originalName: true, metadata: true },
      },
    },
  });

  if (!project) throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  if (project.scenes.length === 0) {
    throw new AppError(422, "PROJECT_HAS_NO_SCENES", "Generate or add scenes before automatic audio production.");
  }

  const scenes = project.scenes as ProjectAudioScene[];
  const timeline = buildTimeline(scenes);
  const durationSeconds = timeline.reduce((max, scene) => Math.max(max, scene.startSeconds + scene.durationSeconds), 0);
  if (durationSeconds <= 0 || durationSeconds > 180) {
    throw new AppError(422, "PROJECT_AUDIO_DURATION_INVALID", "Automatic audio supports reels up to three minutes.");
  }

  const configuredLayers = readLayers(project.audioLayers);
  const assetsById = new Map(project.assets.map((asset) => [asset.id, asset]));
  const existingAutoSfxAssetIds = new Set(
    project.assets.filter((asset) =>
      sourceMetadata(asset.metadata)?.provider === AUTO_SFX_PROVIDER,
    ).map((asset) => asset.id),
  );
  const hasAutomaticSfx = configuredLayers.some((layer) => existingAutoSfxAssetIds.has(layer.assetId));
  const availableAudioSlots = Math.max(0, MAX_AUDIO_LAYERS - configuredLayers.length);
  const newAudioAssets: NewAudioAsset[] = [];
  let musicAssetId: string | null = null;
  let musicSkippedReason: string | null = null;

  if (!project.backgroundMusicAssetId) {
    try {
      const narration = scenes.map((scene) => scene.narration).filter(Boolean);
      const generatedMusic = await generateProjectMusic(
        project.title,
        narration,
        durationSeconds,
        inferMotionIntensity(scenes),
      );
      const musicAsset = await createProjectAssetFromBuffer(
        projectId,
        "auto-music-lyria-" + randomUUID().slice(0, 8) + ".mp3",
        generatedMusic.mimeType,
        generatedMusic.buffer,
        {
          license: "AI_GENERATED",
          provider: "Google Lyria",
          model: generatedMusic.model,
          attribution: "Original AI-generated instrumental soundtrack created for this ANITHIUM Motion Studio project.",
        },
      );
      musicAssetId = musicAsset.id;
    } catch (error) {
      musicSkippedReason = error instanceof Error ? error.message : "The AI soundtrack could not be generated.";
      console.warn("Automatic Lyria soundtrack generation skipped:", musicSkippedReason);
    }
  }

  if (!hasAutomaticSfx && availableAudioSlots > 0) {
    const cues = await planAutomaticSfx(timeline, availableAudioSlots);
    for (const [index, cue] of cues.entries()) {
      const scene = timeline.find((candidate) => candidate.id === cue.sceneId);
      if (!scene) continue;
      const generated = createProceduralSfx(cue.kind, scene.id + "|" + index + "|" + randomUUID());
      const startSeconds = Math.min(
        Math.max(0, durationSeconds - generated.durationSeconds),
        scene.startSeconds + cue.offsetSeconds,
      );
      const fadeOutSeconds = Math.min(0.24, generated.durationSeconds * 0.55);
      const audioLayer = projectAudioLayerInputSchema.parse({
        id: randomUUID(),
        assetId: "pending",
        kind: "SFX",
        startSeconds,
        durationSeconds: generated.durationSeconds,
        volume: cue.volume,
        fadeInSeconds: cue.kind === "TICK" ? 0 : 0.015,
        fadeOutSeconds,
      });

      try {
        const asset = await createProjectAssetFromBuffer(
          projectId,
          safeSfxFilename(cue.kind, index),
          "audio/wav",
          generated.buffer,
          {
            license: "ORIGINAL",
            provider: AUTO_SFX_PROVIDER,
            model: "procedural-sfx-v1",
            attribution: "Original procedural sound effect synthesized by ANITHIUM Motion Studio.",
          },
        );
        newAudioAssets.push({
          assetId: asset.id,
          storageKey: "",
          originalName: asset.originalName,
          layer: { ...audioLayer, assetId: asset.id },
        });
      } catch (error) {
        console.warn("Unable to save procedural SFX for scene " + scene.id + ":", error);
      }
    }
  }

  const assetIdsToClean = [
    ...newAudioAssets.map((item) => item.assetId),
    ...(musicAssetId ? [musicAssetId] : []),
  ];
  if (!musicAssetId && newAudioAssets.length === 0) {
    return {
      music: project.backgroundMusicAssetId ? "preserved" : "unavailable",
      sfxCount: 0,
      skippedReason: musicSkippedReason,
      message: project.backgroundMusicAssetId
        ? "Your existing background music is preserved. No new SFX were needed."
        : "Automatic audio is unavailable. Configure Google Cloud ADC for Lyria; procedural SFX could not be added.",
    };
  }

  let assignedMusic = false;
  let assignedSfxIds: string[] = [];
  try {
    const outcome = await prisma.$transaction(async (transaction) => {
      const locked = await transaction.$queryRawUnsafe<Array<{
        backgroundMusicAssetId: string | null;
        audioLayers: Prisma.JsonValue;
      }>>(
        'SELECT "backgroundMusicAssetId", "audioLayers" FROM "Project" WHERE "id" = $1 AND "archivedAt" IS NULL FOR UPDATE',
        projectId,
      );
      if (locked.length === 0) throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");

      const lockedProject = locked[0]!;
      const currentLayers = readLayers(lockedProject.audioLayers);
      const freeSlots = Math.max(0, MAX_AUDIO_LAYERS - currentLayers.length);
      const toAssign = newAudioAssets
        .filter((item) => item.layer)
        .slice(0, freeSlots);
      const nextLayers = [...currentLayers, ...toAssign.map((item) => item.layer!)];
      const shouldAssignMusic = !lockedProject.backgroundMusicAssetId && musicAssetId !== null;

      if (nextLayers.length === currentLayers.length && !shouldAssignMusic) {
        return { musicAssigned: false, sfxIds: [] as string[] };
      }

      await transaction.project.update({
        where: { id: projectId },
        data: {
          ...(shouldAssignMusic ? {
            backgroundMusicAssetId: musicAssetId,
            backgroundMusicVolume: 0.115,
            backgroundMusicFadeInSeconds: 1.2,
            backgroundMusicFadeOutSeconds: 1.8,
          } : {}),
          ...(nextLayers.length > currentLayers.length ? {
            audioLayers: nextLayers as Prisma.InputJsonValue,
          } : {}),
          updatedAt: new Date(),
        },
      });
      await saveProjectVersion(transaction, projectId);
      return {
        musicAssigned: shouldAssignMusic,
        sfxIds: toAssign.map((item) => item.assetId),
      };
    });

    assignedMusic = outcome.musicAssigned;
    assignedSfxIds = outcome.sfxIds;
  } catch (error) {
    await deleteUnattachedAssets(assetIdsToClean).catch(() => undefined);
    throw error;
  }

  const assignedSfxSet = new Set(assignedSfxIds);
  const unattachedIds = [
    ...newAudioAssets.filter((item) => !assignedSfxSet.has(item.assetId)).map((item) => item.assetId),
    ...(musicAssetId && !assignedMusic ? [musicAssetId] : []),
  ];
  if (unattachedIds.length > 0) {
    await deleteUnattachedAssets(unattachedIds).catch((error) => {
      console.error("Unable to clean up unused automatic audio assets:", error);
    });
  }

  const sfxCount = assignedSfxIds.length;
  const musicStatus = assignedMusic
    ? "generated"
    : project.backgroundMusicAssetId
      ? "preserved"
      : "unavailable";
  const notes = [
    assignedMusic
      ? "An original Lyria instrumental soundtrack was added."
      : project.backgroundMusicAssetId
        ? "Existing background music was preserved."
        : "Lyria music generation was unavailable; no background music was replaced.",
    sfxCount > 0
      ? sfxCount + " original procedural sound effect" + (sfxCount === 1 ? " was" : "s were") + " added."
      : hasAutomaticSfx
        ? "Existing automatic SFX were preserved."
        : "No additional SFX were available.",
  ];
  if (musicSkippedReason) notes.push(musicSkippedReason);

  return {
    music: musicStatus,
    sfxCount,
    message: notes.join(" "),
    ...(musicSkippedReason ? { musicSkippedReason } : {}),
  };
}
