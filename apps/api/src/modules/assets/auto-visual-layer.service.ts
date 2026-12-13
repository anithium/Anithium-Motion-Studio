import { randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { projectVisualLayerInputSchema, type ProjectAspectRatio } from "@anithium/shared";
import { prisma } from "../../infrastructure/database/prisma.js";
import { AppError } from "../../errors/app-error.js";
import { createProjectAssetFromBuffer, removeStoredAssetFiles } from "./asset-storage.service.js";
import { generateSceneImage } from "./gemini-image-generation.js";
import { planAutoVisualLayers, type AutoVisualLayerPlan } from "./auto-visual-layer-planner.js";

const MAX_GENERATED_LAYERS_PER_RUN = 4;
const MAX_SCENES_PER_PLAN = 12;

type ProjectSceneRow = {
  id: string;
  title: string;
  headline: string | null;
  body: string | null;
  narration: string;
  visualType: string;
  visualBrief: string | null;
  durationSeconds: number;
  visualLayers: unknown;
};

function currentVisualLayerCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function generatedStickerFilename(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 42) || "scene-visual";
  return slug + "-sticker-gemini.png";
}

async function removeUnassignedGeneratedAsset(assetId: string): Promise<void> {
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: assetId },
    select: { id: true, storageKey: true },
  });
  if (!asset) return;
  const assignmentCount = await prisma.sceneAsset.count({ where: { assetId } });
  if (assignmentCount > 0) return;
  await prisma.mediaAsset.deleteMany({ where: { id: assetId } });
  await removeStoredAssetFiles([asset.storageKey]);
}

async function persistGeneratedLayer(
  projectId: string,
  scene: ProjectSceneRow,
  assetId: string,
  plan: AutoVisualLayerPlan,
) {
  const layer = projectVisualLayerInputSchema.parse({
    id: randomUUID(),
    assetId,
    role: plan.role,
    x: plan.x,
    y: plan.y,
    width: plan.width,
    height: plan.height,
    rotation: plan.rotation,
    opacity: 1,
    startSeconds: 0,
    durationSeconds: scene.durationSeconds,
    entrance: plan.entrance,
    loop: plan.loop,
    exit: plan.exit,
  });

  return prisma.$transaction(async (transaction) => {
    const lockedProject = await transaction.$queryRaw<Array<{ id: string }>>\`
      SELECT "id" FROM "Project"
      WHERE "id" = \${projectId} AND "archivedAt" IS NULL
      FOR UPDATE
    \`;
    if (lockedProject.length === 0) {
      throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
    }

    const lockedScene = await transaction.scene.findFirst({
      where: { id: scene.id, projectId },
      select: { id: true, visualLayers: true, durationSeconds: true },
    });
    if (!lockedScene) throw new AppError(404, "SCENE_NOT_FOUND", "The requested scene no longer exists.");

    const existingLayers = Array.isArray(lockedScene.visualLayers)
      ? lockedScene.visualLayers as Array<Record<string, unknown>>
      : [];
    if (existingLayers.length >= 5) return null;

    const assignmentPosition = await transaction.sceneAsset.count({ where: { sceneId: scene.id } });
    await transaction.sceneAsset.create({
      data: { sceneId: scene.id, assetId, position: assignmentPosition },
    });

    const persistedLayer = {
      ...layer,
      durationSeconds: Math.min(layer.durationSeconds, lockedScene.durationSeconds),
    };
    await transaction.scene.update({
      where: { id: scene.id },
      data: { visualLayers: [...existingLayers, persistedLayer] as Prisma.InputJsonValue },
    });
    await transaction.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    });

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

    return persistedLayer;
  });
}

export async function autoGenerateProjectVisualLayers(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: {
      id: true,
      aspectRatio: true,
      scenes: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          title: true,
          headline: true,
          body: true,
          narration: true,
          visualType: true,
          visualBrief: true,
          durationSeconds: true,
          visualLayers: true,
        },
      },
    },
  });

  if (!project) throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  if (project.scenes.length === 0) {
    throw new AppError(422, "PROJECT_HAS_NO_SCENES", "Generate or add scenes before creating foreground visuals.");
  }

  const scenes = project.scenes as ProjectSceneRow[];
  const eligibleScenes = scenes
    .filter((scene) => currentVisualLayerCount(scene.visualLayers) < 5)
    .slice(0, MAX_SCENES_PER_PLAN);
  const skipped = scenes
    .filter((scene) => currentVisualLayerCount(scene.visualLayers) >= 5)
    .map((scene) => ({
      sceneId: scene.id,
      sceneTitle: scene.title,
      reason: "This scene already has the maximum of five foreground visual layers.",
    }));

  const plans = await planAutoVisualLayers(
    eligibleScenes.map((scene) => ({
      id: scene.id,
      title: scene.title,
      headline: scene.headline,
      body: scene.body,
      narration: scene.narration,
      visualType: scene.visualType,
      visualBrief: scene.visualBrief,
      durationSeconds: scene.durationSeconds,
      existingLayerCount: currentVisualLayerCount(scene.visualLayers),
    })),
    project.aspectRatio as ProjectAspectRatio,
  );
  const selectedPlans = plans.slice(0, MAX_GENERATED_LAYERS_PER_RUN);
  const plansByScene = new Map(selectedPlans.map((plan) => [plan.sceneId, plan]));
  const skippedByLimit = plans.slice(MAX_GENERATED_LAYERS_PER_RUN);
  for (const plan of skippedByLimit) {
    const scene = eligibleScenes.find((candidate) => candidate.id === plan.sceneId);
    if (scene) skipped.push({
      sceneId: scene.id,
      sceneTitle: scene.title,
      reason: "The automatic visual-generation limit is four new stickers per run. Run it again for more layers.",
    });
  }

  const generated: Array<{
    sceneId: string;
    sceneTitle: string;
    asset: {
      id: string;
      originalName: string;
      type: string;
      mimeType: string;
      sizeBytes: number;
      metadata: unknown;
    };
    layer: unknown;
  }> = [];

  for (const scene of eligibleScenes) {
    const plan = plansByScene.get(scene.id);
    if (!plan) {
      skipped.push({
        sceneId: scene.id,
        sceneTitle: scene.title,
        reason: "The AI art director decided that an extra sticker would distract from this scene or is not needed.",
      });
      continue;
    }

    let assetId: string | null = null;
    try {
      const image = await generateSceneImage(
        {
          id: scene.id,
          title: scene.title,
          headline: scene.headline,
          body: scene.body,
          narration: scene.narration,
          visualType: scene.visualType,
          visualBrief: scene.visualBrief,
          durationSeconds: scene.durationSeconds,
        },
        project.aspectRatio as ProjectAspectRatio,
        { transparentBackground: true, prompt: plan.visualPrompt },
      );
      const asset = await createProjectAssetFromBuffer(
        projectId,
        generatedStickerFilename(scene.title),
        image.mimeType,
        image.buffer,
        {
          license: "AI_GENERATED",
          provider: "Google Gemini",
          model: image.model,
          attribution: "AI-generated transparent foreground visual. Generated with Google Gemini.",
        },
      );
      assetId = asset.id;

      const layer = await persistGeneratedLayer(projectId, scene, asset.id, plan);
      if (!layer) {
        await removeUnassignedGeneratedAsset(asset.id);
        skipped.push({
          sceneId: scene.id,
          sceneTitle: scene.title,
          reason: "This scene reached the five-layer limit while the new sticker was being generated.",
        });
        continue;
      }

      generated.push({
        sceneId: scene.id,
        sceneTitle: scene.title,
        asset: {
          id: asset.id,
          originalName: asset.originalName,
          type: asset.type,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          metadata: asset.metadata,
        },
        layer,
      });
    } catch (error) {
      if (assetId) await removeUnassignedGeneratedAsset(assetId).catch(() => undefined);
      const message = error instanceof Error ? error.message : "The transparent visual could not be generated.";
      skipped.push({ sceneId: scene.id, sceneTitle: scene.title, reason: message });
    }
  }

  const addedCount = generated.length;
  return {
    added: generated,
    skipped,
    generatedCount: addedCount,
    provider: "Google Gemini",
    message: addedCount > 0
      ? addedCount + " transparent foreground visual" + (addedCount === 1 ? " was" : "s were") + " generated and attached."
      : "No additional stickers were needed or could be generated for the current scenes.",
    limitPerRun: MAX_GENERATED_LAYERS_PER_RUN,
  };
}
