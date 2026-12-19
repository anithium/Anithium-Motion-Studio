import { prisma } from "../../infrastructure/database/prisma.js";
import { AppError } from "../../errors/app-error.js";
import { createProjectAssetFromBuffer, removeStoredAssetFiles } from "./asset-storage.service.js";
import { planSceneVisualAssets } from "./auto-asset-planner.js";
import { generateSceneImage } from "./gemini-image-generation.js";
import { downloadOpenverseImage, searchOpenverseImages } from "./openverse.provider.js";

type AcquiredSceneAsset = {
  sceneId: string;
  sceneTitle: string;
  assetId: string;
  asset: {
    id: string;
    originalName: string;
    type: string;
    mimeType: string;
    sizeBytes: number;
    metadata: unknown;
  };
};

type SkippedScene = { sceneId: string; sceneTitle: string; reason: string };

const searchCache = new Map<string, { expiresAt: number; results: Awaited<ReturnType<typeof searchOpenverseImages>> }>();
const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_CACHE_MAX_ENTRIES = 200;
const MAX_GENERATED_IMAGES_PER_RUN = 4;

async function searchCached(query: string) {
  const key = query.trim().toLowerCase().replace(/\s+/g, " ");
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;
  const results = await searchOpenverseImages(query);
  if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, results });
  return results;
}

function imageExtension(mimeType: string): string {
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/gif") return ".gif";
  return ".jpg";
}

function createAssetFilename(title: string, mimeType: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "discovered-visual";
  return slug + "-openverse" + imageExtension(mimeType);
}

function createGeneratedAssetFilename(title: string, mimeType: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "generated-visual";
  return slug + "-gemini" + imageExtension(mimeType);
}

function getAssetSourceDetails(metadata: unknown): Record<string, unknown> | null {
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) return null;
  const source = (metadata as Record<string, unknown>).source;
  return typeof source === "object" && source !== null && !Array.isArray(source)
    ? source as Record<string, unknown>
    : null;
}

function isAutoAcquiredVisual(metadata: unknown): boolean {
  const details = getAssetSourceDetails(metadata);
  if (!details) return false;
  if (details.origin === "USER_UPLOAD") return false;
  return details.origin === "AUTO_ACQUIRED" ||
    details.license === "AI_GENERATED" ||
    (typeof details.provider === "string" && details.provider.length > 0) ||
    (typeof details.model === "string" && details.model.length > 0);
}

function isUserProvidedVisual(metadata: unknown): boolean {
  const details = getAssetSourceDetails(metadata);
  if (!details) return true;
  if (details.origin === "USER_UPLOAD") return true;
  if (details.origin === "AUTO_ACQUIRED") return false;
  return details.license !== "AI_GENERATED" &&
    !(typeof details.provider === "string" && details.provider.length > 0) &&
    !(typeof details.model === "string" && details.model.length > 0);
}

async function removeUnattachedAssets(assetIds: string[]) {
  if (assetIds.length === 0) return;
  const records = await prisma.mediaAsset.findMany({
    where: { id: { in: assetIds } },
    select: { id: true, storageKey: true },
  });
  const assignedIds = await prisma.sceneAsset.findMany({
    where: { assetId: { in: assetIds } },
    select: { assetId: true },
  });
  const assigned = new Set(assignedIds.map((item) => item.assetId));
  const orphanRecords = records.filter((record) => !assigned.has(record.id));
  if (orphanRecords.length === 0) return;
  await prisma.mediaAsset.deleteMany({ where: { id: { in: orphanRecords.map((record) => record.id) } } });
  await removeStoredAssetFiles(orphanRecords.map((record) => record.storageKey));
}

export async function autoDiscoverProjectAssets(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: {
      assets: {
        where: { deletedAt: null, type: { in: ["IMAGE", "VIDEO"] } },
        orderBy: { createdAt: "asc" },
        select: { id: true, type: true, originalName: true, mimeType: true, sizeBytes: true, metadata: true },
      },
      scenes: {
        orderBy: { position: "asc" },
        include: {
          assets: {
            where: { asset: { deletedAt: null } },
            include: { asset: { select: { id: true, type: true, metadata: true } } },
          },
        },
      },
    },
  });

  if (!project) throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  if (project.scenes.length === 0) {
    throw new AppError(422, "PROJECT_HAS_NO_SCENES", "Generate or add scenes before discovering visual assets.");
  }

  function getVisualLayerAssetIds(scene: { visualLayers: unknown }): Set<string> {
    if (!Array.isArray(scene.visualLayers)) return new Set();
    return new Set(scene.visualLayers.flatMap((layer) =>
      typeof layer === "object" && layer !== null && !Array.isArray(layer) &&
      typeof (layer as Record<string, unknown>).assetId === "string"
        ? [(layer as Record<string, unknown>).assetId as string]
        : [],
    ));
  }

  type ProjectSceneWithAssets = NonNullable<typeof project>["scenes"][number];
  function getSceneBackgrounds(scene: ProjectSceneWithAssets) {
    const visualLayerAssetIds = getVisualLayerAssetIds(scene);
    return scene.assets.filter((assignment) =>
      (assignment.asset.type === "IMAGE" || assignment.asset.type === "VIDEO") &&
      !visualLayerAssetIds.has(assignment.assetId),
    );
  }

  const scenesNeedingVisuals = project.scenes.filter((scene) => getSceneBackgrounds(scene).length === 0);
  const scenesEligibleForUploads = project.scenes.filter((scene) => {
    const existingBackgrounds = getSceneBackgrounds(scene);
    return existingBackgrounds.length === 0 ||
      existingBackgrounds.some((assignment) => isAutoAcquiredVisual(assignment.asset.metadata));
  });
  const assignedAssetIds = new Set(project.scenes.flatMap((scene) => scene.assets.map((assignment) => assignment.assetId)));
  const availableUploads = project.assets.filter((asset) => !assignedAssetIds.has(asset.id) && isUserProvidedVisual(asset.metadata));
  const manualAssignments: AcquiredSceneAsset[] = [];
  const unusedUploads = [...availableUploads];

  const scoreAssetForScene = (assetName: string, scene: { title: string; headline: string | null; body: string | null; narration: string }) => {
    const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((word) => word.length > 2);
    const assetWords = new Set(normalise(assetName));
    const sceneWords = new Set(normalise([scene.title, scene.headline ?? "", scene.body ?? "", scene.narration].join(" ")));
    let score = 0;
    for (const word of assetWords) if (sceneWords.has(word)) score += word.length > 5 ? 3 : 1;
    return score;
  };

  for (const scene of scenesEligibleForUploads) {
    if (unusedUploads.length === 0) break;
    const ranked = unusedUploads
      .map((asset, index) => ({ asset, index, score: scoreAssetForScene(asset.originalName, scene) }))
      .sort((left, right) => right.score - left.score || left.index - right.index);
    const selected = ranked[0]?.asset;
    if (!selected) continue;
    unusedUploads.splice(unusedUploads.findIndex((asset) => asset.id === selected.id), 1);
    manualAssignments.push({
      sceneId: scene.id,
      sceneTitle: scene.title,
      assetId: selected.id,
      asset: {
        id: selected.id,
        originalName: selected.originalName,
        type: selected.type,
        mimeType: selected.mimeType,
        sizeBytes: Number(selected.sizeBytes),
        metadata: selected.metadata,
      },
    });
  }

  const manuallyAssignedSceneIds = new Set(manualAssignments.map((item) => item.sceneId));
  const scenesForDiscovery = scenesNeedingVisuals.filter((scene) => !manuallyAssignedSceneIds.has(scene.id));
  const skipped: SkippedScene[] = project.scenes
    .filter((scene) => !scenesNeedingVisuals.some((candidate) => candidate.id === scene.id))
    .map((scene) => ({
      sceneId: scene.id,
      sceneTitle: scene.title,
      reason: "An existing scene image or video was preserved; automatic discovery never replaces manually selected visuals.",
    }));

  if (scenesNeedingVisuals.length === 0) {
    return { added: [], skipped, provider: "Auto Asset Engine", generatedCount: 0, discoveredCount: 0, message: "All scenes already have a visual asset." };
  }

  const eligibleScenes = scenesForDiscovery.slice(0, 12);
  for (const scene of scenesForDiscovery.slice(12)) {
    skipped.push({
      sceneId: scene.id,
      sceneTitle: scene.title,
      reason: "Automatic discovery is limited to twelve scenes per run. Run it again for the remaining scenes.",
    });
  }

  const plans = await planSceneVisualAssets(
    eligibleScenes.map((scene) => ({
      id: scene.id,
      title: scene.title,
      headline: scene.headline,
      body: scene.body,
      narration: scene.narration,
      visualType: scene.visualType,
      visualBrief: scene.visualBrief,
      durationSeconds: scene.durationSeconds,
    })),
    project.aspectRatio as "9:16" | "16:9" | "1:1",
  );
  const planByScene = new Map(plans.map((plan) => [plan.sceneId, plan]));
  const acquired: AcquiredSceneAsset[] = [...manualAssignments];
  const usedCandidateIds = new Set<string>();
  const providersUsed = new Set<string>();
  if (manualAssignments.length > 0) providersUsed.add("Project Uploads");
  let generatedCount = 0;

  for (const scene of eligibleScenes) {
    const plan = planByScene.get(scene.id);
    if (!plan || plan.assetMode === "NONE") {
      skipped.push({
        sceneId: scene.id,
        sceneTitle: scene.title,
        reason: plan?.rationale || "The visual planner recommends native motion graphics instead of a stock image.",
      });
      continue;
    }

    let acquiredForScene = false;

    if (plan.assetMode === "GENERATE" && generatedCount < MAX_GENERATED_IMAGES_PER_RUN) {
      try {
        const generated = await generateSceneImage({
          id: scene.id,
          title: scene.title,
          headline: scene.headline,
          body: scene.body,
          narration: scene.narration,
          visualType: scene.visualType,
          visualBrief: scene.visualBrief,
          durationSeconds: scene.durationSeconds,
        }, project.aspectRatio as "9:16" | "16:9" | "1:1");
        const asset = await createProjectAssetFromBuffer(
          projectId,
          createGeneratedAssetFilename(scene.title, generated.mimeType),
          generated.mimeType,
          generated.buffer,
          {
            license: "AI_GENERATED",
            provider: "Google Gemini",
            model: generated.model,
            attribution: "AI-generated scene visual. Generated with Google Gemini; no third-party stock image source.",
          },
        );
        generatedCount += 1;
        providersUsed.add("Gemini");
        acquired.push({
          sceneId: scene.id,
          sceneTitle: scene.title,
          assetId: asset.id,
          asset: {
            id: asset.id,
            originalName: asset.originalName,
            type: asset.type,
            mimeType: asset.mimeType,
            sizeBytes: asset.sizeBytes,
            metadata: asset.metadata,
          },
        });
        acquiredForScene = true;
      } catch (error) {
        console.warn("Gemini image generation failed for scene " + scene.id + "; trying licensed discovery:", error);
      }
    }

    if (!acquiredForScene) {
      try {
        const candidates = await searchCached(plan.searchQuery);
        for (const candidate of candidates) {
          if (usedCandidateIds.has(candidate.id)) continue;
          try {
            const downloaded = await downloadOpenverseImage(candidate.mediaUrl);
            const asset = await createProjectAssetFromBuffer(
              projectId,
              createAssetFilename(candidate.title, downloaded.mimeType),
              downloaded.mimeType,
              downloaded.buffer,
              {
                license: candidate.license,
                sourceUrl: candidate.sourceUrl,
                licenseUrl: candidate.licenseUrl,
                attribution: candidate.creator + " — " + candidate.title + " (via Openverse)",
              },
            );
            usedCandidateIds.add(candidate.id);
            providersUsed.add("Openverse");
            acquired.push({
              sceneId: scene.id,
              sceneTitle: scene.title,
              assetId: asset.id,
              asset: {
                id: asset.id,
                originalName: asset.originalName,
                type: asset.type,
                mimeType: asset.mimeType,
                sizeBytes: asset.sizeBytes,
                metadata: asset.metadata,
              },
            });
            acquiredForScene = true;
            break;
          } catch (error) {
            console.warn("Unable to acquire Openverse image for scene " + scene.id + ":", error);
          }
        }
      } catch (error) {
        console.warn("Openverse discovery failed for scene " + scene.id + ":", error);
      }
    }

    if (!acquiredForScene) {
      skipped.push({
        sceneId: scene.id,
        sceneTitle: scene.title,
        reason: "No generated or licensed visual could be acquired. Native motion graphics remain available for this scene.",
      });
    }
  }

  if (acquired.length === 0) {
    return { added: [], skipped, provider: "Auto Asset Engine", generatedCount: 0, discoveredCount: 0, message: "No new visuals were added." };
  }

  const manualUploadIds = new Set(manualAssignments.map((item) => item.assetId));
  let replacedAutomatedBackgrounds = 0;
  let attachedIds: string[];
  try {
    attachedIds = await prisma.$transaction(async (transaction) => {
      const lockedProject = await transaction.$queryRawUnsafe<Array<{ id: string }>>(
        'SELECT "id" FROM "Project" WHERE "id" = $1 AND "archivedAt" IS NULL FOR UPDATE',
        projectId,
      );
      if (lockedProject.length === 0) throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");

      const attached: string[] = [];
      for (const item of acquired) {
        const lockedScenes = await transaction.$queryRawUnsafe<Array<{ id: string; visualLayers: unknown }>>(
          'SELECT "id", "visualLayers" FROM "Scene" WHERE "id" = $1 AND "projectId" = $2 FOR UPDATE',
          item.sceneId,
          projectId,
        );
        const lockedScene = lockedScenes[0];
        if (!lockedScene) continue;

        const visualLayerAssetIds = new Set(
          Array.isArray(lockedScene.visualLayers)
            ? lockedScene.visualLayers.flatMap((layer) =>
                typeof layer === "object" && layer !== null && !Array.isArray(layer) &&
                typeof (layer as Record<string, unknown>).assetId === "string"
                  ? [(layer as Record<string, unknown>).assetId as string]
                  : [],
              )
            : [],
        );
        const existingVisuals = await transaction.sceneAsset.findMany({
          where: { sceneId: item.sceneId, asset: { deletedAt: null, type: { in: ["IMAGE", "VIDEO"] } } },
          select: {
            id: true,
            assetId: true,
            asset: { select: { metadata: true } },
          },
        });
        const existingBackground = existingVisuals.find((assignment) => !visualLayerAssetIds.has(assignment.assetId));

        if (existingBackground) {
          const isIncomingManualUpload = manualUploadIds.has(item.assetId);
          const canReplaceAutomaticBackground =
            isIncomingManualUpload && isAutoAcquiredVisual(existingBackground.asset.metadata);
          if (!canReplaceAutomaticBackground) continue;

          // A user upload takes precedence over an automatically generated or
          // stock-discovered background. Existing user-selected media and
          // transparent visual-layer assignments are never replaced.
          await transaction.sceneAsset.delete({ where: { id: existingBackground.id } });
          replacedAutomatedBackgrounds += 1;
        }

        const position = await transaction.sceneAsset.count({ where: { sceneId: item.sceneId } });
        await transaction.sceneAsset.create({ data: { sceneId: item.sceneId, assetId: item.assetId, position } });
        attached.push(item.assetId);
      }

      if (attached.length > 0) {
        await transaction.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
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
                      select: { id: true, type: true, originalName: true, mimeType: true, width: true, height: true },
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
            snapshot: JSON.parse(JSON.stringify(snapshotProject)),
          },
        });
      }
      return attached;
    });
  } catch (error) {
    await removeUnattachedAssets(acquired.map((item) => item.assetId)).catch(() => undefined);
    throw error;
  }

  const attachedSet = new Set(attachedIds);
  await removeUnattachedAssets(acquired.filter((item) => !attachedSet.has(item.assetId)).map((item) => item.assetId));

  const added = acquired.filter((item) => attachedSet.has(item.assetId)).map((item) => ({
    sceneId: item.sceneId,
    sceneTitle: item.sceneTitle,
    asset: item.asset,
  }));
  const generatedCountAdded = added.filter((item) => {
    const metadata = item.asset.metadata;
    if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) return false;
    const source = (metadata as Record<string, unknown>).source;
    return typeof source === "object" && source !== null &&
      !Array.isArray(source) && (source as Record<string, unknown>).license === "AI_GENERATED";
  }).length;
  const uploadedCountAdded = added.filter((item) => manualUploadIds.has(item.asset.id)).length;
  const discoveredCountAdded = added.length - generatedCountAdded - uploadedCountAdded;
  for (const item of acquired) {
    if (!attachedSet.has(item.assetId)) {
      skipped.push({
        sceneId: item.sceneId,
        sceneTitle: item.sceneTitle,
        reason: "A visual was added to this scene while discovery was running, so the existing visual was preserved.",
      });
    }
  }

  return {
    added,
    skipped,
    provider: [...providersUsed].join(" + ") || "Auto Asset Engine",
    generatedCount: generatedCountAdded,
    discoveredCount: discoveredCountAdded,
    message: added.length + " scene visual" + (added.length === 1 ? " was" : "s were") +
      " added (" + uploadedCountAdded + " existing uploads reused, " + generatedCountAdded +
      " AI-generated, " + discoveredCountAdded + " licensed downloads" +
      (replacedAutomatedBackgrounds > 0 ? "; " + replacedAutomatedBackgrounds + " automatic background" +
        (replacedAutomatedBackgrounds === 1 ? " replaced" : "s replaced") + " with your uploads" : "") + ").",
  };
}
