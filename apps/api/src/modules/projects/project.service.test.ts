import assert from "node:assert/strict";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  createProjectInputSchema,
  listProjectsQuerySchema,
  updateProjectInputSchema,
  renderManifestSchema,
} from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import { env } from "../../config/env.js";
import { renderAttemptStorageKey } from "../../workers/render-worker-lease.js";
import { createProjectRenderJob } from "../render-jobs/render-job.service.js";
import { deleteAsset } from "../assets/asset-storage.service.js";
import {
  archiveProject,
  createProject,
  getProject,
  listProjects,
  permanentlyDeleteProject,
  updateProject,
} from "./project.service.js";

test("project lifecycle persists scenes, image assignments, render manifests and versions", async () => {
  await prisma.$connect();

  const titlePrefix = `integration-${randomUUID()}`;
  let projectId: string | undefined;
  let mediaAssetId: string | undefined;
  let audioAssetId: string | undefined;

  try {
    const created = await createProject(createProjectInputSchema.parse({
      title: titlePrefix,
      description: "Project created by the API integration test.",
      aspectRatio: "16:9",
      scenes: [
        {
          title: "Opening hook",
          headline: "A WEBSITE CAN MANIPULATE AI",
          narration: "An agent reads untrusted external content.",
          visualType: "KINETIC_TYPOGRAPHY",
          durationSeconds: 6,
        },
        {
          title: "Protection",
          headline: "LIMIT PERMISSIONS",
          narration: "Require approval for sensitive actions.",
          visualType: "ANIMATED_INTERFACE",
          durationSeconds: 5,
        },
      ],
    }));

    projectId = created.id;
    assert.equal(created.scenes.length, 2);
    assert.equal(created.scenes[0]?.position, 0);
    assert.equal(created.scenes[1]?.position, 1);
    assert.equal(created.width, 1920);
    assert.equal(created.height, 1080);

    const initialDetail = await getProject(created.id);
    assert.equal(initialDetail.versions[0]?.version, 1);

    const imageAsset = await prisma.mediaAsset.create({
      data: {
        projectId: created.id,
        type: "IMAGE",
        originalName: "scene-background.png",
        storageKey: `images/${randomUUID()}.png`,
        mimeType: "image/png",
        sizeBytes: BigInt(64),
        checksumSha256: "a".repeat(64),
      },
    });
    mediaAssetId = imageAsset.id;

    const audioAsset = await prisma.mediaAsset.create({
      data: {
        projectId: created.id,
        type: "AUDIO",
        originalName: "scene-voiceover.wav",
        storageKey: `audios/${randomUUID()}.wav`,
        mimeType: "audio/wav",
        sizeBytes: BigInt(128),
        checksumSha256: "b".repeat(64),
      },
    });
    audioAssetId = audioAsset.id;

    await updateProject(created.id, updateProjectInputSchema.parse({
      expectedVersion: 1,
      scenes: [
        {
          title: "Opening hook",
          headline: "A WEBSITE CAN MANIPULATE AI",
          narration: "An agent reads untrusted external content.",
          visualType: "KINETIC_TYPOGRAPHY",
          durationSeconds: 6,
          assetIds: [imageAsset.id, audioAsset.id],
        },
        {
          title: "Protection",
          headline: "LIMIT PERMISSIONS",
          narration: "Require approval for sensitive actions.",
          visualType: "ANIMATED_INTERFACE",
          durationSeconds: 5,
          assetIds: [],
        },
      ],
    }));

    const linkedProject = await getProject(created.id);
    assert.equal(linkedProject.scenes[0]?.assets[0]?.assetId, imageAsset.id);
    assert.equal(linkedProject.scenes[0]?.assets.find((item) => item.assetId === imageAsset.id)?.asset.originalName, "scene-background.png");
    assert.equal(linkedProject.scenes[0]?.assets.find((item) => item.assetId === audioAsset.id)?.asset.originalName, "scene-voiceover.wav");
    assert.equal(linkedProject.versions[0]?.version, 2);
    await assert.rejects(
      () => deleteAsset(imageAsset.id),
      (error: unknown) => error instanceof AppError && error.statusCode === 409,
    );

    const renderJob = await createProjectRenderJob(created.id);
    assert.equal(renderJob.status, "QUEUED");
    assert.equal(renderJob.progress, 0);

    const storedRenderJob = await prisma.renderJob.findUniqueOrThrow({
      where: { id: renderJob.id },
      select: { manifest: true },
    });
    const manifest = storedRenderJob.manifest as {
      width: number;
      height: number;
      fps: number;
      scenes: Array<{
        headline: string;
        narration?: string;
        durationFrames: number;
        imageAsset?: { storageKey: string; mimeType: string };
        audioAsset?: { storageKey: string; mimeType: string };
      }>;
    };
    assert.equal(manifest.width, 1920);
    assert.equal(manifest.height, 1080);
    assert.equal(manifest.scenes.length, 2);
    assert.equal(manifest.scenes[0]?.headline, "A WEBSITE CAN MANIPULATE AI");
    assert.equal(manifest.scenes[0]?.narration, "An agent reads untrusted external content.");
    assert.equal(manifest.scenes[0]?.durationFrames, 180);
    assert.equal(manifest.scenes[0]?.imageAsset?.storageKey, imageAsset.storageKey);
    assert.equal(manifest.scenes[0]?.imageAsset?.mimeType, "image/png");
    assert.equal(manifest.scenes[0]?.audioAsset?.storageKey, audioAsset.storageKey);
    assert.equal(manifest.scenes[0]?.audioAsset?.mimeType, "audio/wav");
    assert.equal(manifest.scenes[1]?.imageAsset, undefined);
    assert.equal(manifest.scenes[1]?.audioAsset, undefined);

    await updateProject(created.id, updateProjectInputSchema.parse({
      expectedVersion: 2,
      title: `${titlePrefix}-updated`,
      scenes: [
        {
          title: "Single revised scene",
          headline: "REVIEW BEFORE YOU ACT",
          visualType: "DIAGRAM",
          durationSeconds: 8,
          assetIds: [],
        },
      ],
    }));

    await assert.rejects(
      () => updateProject(created.id, updateProjectInputSchema.parse({
        expectedVersion: 2,
        title: "Stale editor update",
      })),
      (error: unknown) => error instanceof AppError && error.statusCode === 409,
    );

    const updatedDetail = await getProject(created.id);
    assert.equal(updatedDetail.title, `${titlePrefix}-updated`);
    assert.equal(updatedDetail.scenes.length, 1);
    assert.equal(updatedDetail.scenes[0]?.position, 0);
    assert.deepEqual(
      updatedDetail.versions.map((item) => item.version),
      [3, 2, 1],
    );

    const activeProjects = await listProjects(listProjectsQuerySchema.parse({
      q: titlePrefix,
      page: "1",
      pageSize: "10",
    }));
    assert.equal(activeProjects.pagination.total, 1);

    await archiveProject(created.id);
    await assert.rejects(
      () => getProject(created.id),
      (error: unknown) => error instanceof AppError && error.statusCode === 404,
    );

    const archivedProjects = await listProjects(listProjectsQuerySchema.parse({
      status: "ARCHIVED",
      q: titlePrefix,
    }));
    assert.equal(archivedProjects.pagination.total, 1);
  } finally {
    if (mediaAssetId) {
      await prisma.mediaAsset.delete({ where: { id: mediaAssetId } }).catch(() => undefined);
    }
    if (audioAssetId) {
      await prisma.mediaAsset.delete({ where: { id: audioAssetId } }).catch(() => undefined);
    }
    if (projectId) {
      await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


test("only narration changes invalidate the project master voiceover", async () => {
  await prisma.$connect();
  const title = "master-voiceover-invalidation-" + randomUUID();
  let projectId: string | undefined;
  let voiceoverId: string | undefined;

  try {
    const project = await createProject(createProjectInputSchema.parse({
      title,
      aspectRatio: "9:16",
      scenes: [{
        title: "Opening",
        headline: "FIRST HEADLINE",
        narration: "A natural Hinglish narration.",
        visualType: "KINETIC_TYPOGRAPHY",
        visualBrief: "Large type enters from the left.",
        durationSeconds: 5,
      }],
    }));
    projectId = project.id;

    const voiceover = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        type: "AUDIO",
        originalName: "project-voiceover-test.wav",
        storageKey: "audios/" + randomUUID() + ".wav",
        mimeType: "audio/wav",
        sizeBytes: BigInt(128),
        checksumSha256: "c".repeat(64),
        durationSeconds: 5,
      },
    });
    voiceoverId = voiceover.id;

    await updateProject(project.id, updateProjectInputSchema.parse({
      expectedVersion: 1,
      scenes: [{
        title: "Opening",
        headline: "UPDATED HEADLINE",
        narration: "A natural Hinglish narration.",
        visualType: "ANIMATED_INTERFACE",
        visualBrief: "Show a secure interface card.",
        durationSeconds: 5,
        assetIds: [],
      }],
    }));

    const afterVisualEdit = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: voiceover.id } });
    assert.equal(afterVisualEdit.deletedAt, null);

    await updateProject(project.id, updateProjectInputSchema.parse({
      expectedVersion: 2,
      scenes: [{
        title: "Opening",
        headline: "UPDATED HEADLINE",
        narration: "A different Hinglish narration.",
        visualType: "ANIMATED_INTERFACE",
        visualBrief: "Show a secure interface card.",
        durationSeconds: 5,
        assetIds: [],
      }],
    }));

    const afterNarrationEdit = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: voiceover.id } });
    assert.ok(afterNarrationEdit.deletedAt instanceof Date);
  } finally {
    if (projectId) await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    if (voiceoverId) await prisma.mediaAsset.delete({ where: { id: voiceoverId } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});


test("permanently deletes project records, media files and completed/active render outputs", async () => {
  await prisma.$connect();

  const title = "permanent-delete-" + randomUUID();
  const assetStorageKey = "audios/permanent-delete-" + randomUUID() + ".wav";
  const completedRenderKey = "renders/permanent-delete-" + randomUUID() + "/complete.mp4";
  const activeLeaseId = randomUUID();
  let projectId: string | undefined;
  const filesToClean: string[] = [];

  try {
    const project = await createProject(createProjectInputSchema.parse({
      title,
      aspectRatio: "9:16",
      scenes: [{
        title: "Opening",
        headline: "DELETE TEST",
        narration: "A test narration.",
        visualType: "KINETIC_TYPOGRAPHY",
        durationSeconds: 5,
      }],
    }));
    projectId = project.id;

    const asset = await prisma.mediaAsset.create({
      data: {
        projectId,
        type: "AUDIO",
        originalName: "project-voiceover-delete-test.wav",
        storageKey: assetStorageKey,
        mimeType: "audio/wav",
        sizeBytes: BigInt(128),
        checksumSha256: "d".repeat(64),
      },
    });
    await prisma.sceneAsset.create({
      data: { sceneId: project.scenes[0]!.id, assetId: asset.id, position: 0 },
    });

    const completedJob = await createProjectRenderJob(projectId);
    await prisma.renderJob.update({
      where: { id: completedJob.id },
      data: {
        status: "COMPLETED",
        progress: 100,
        outputStorageKey: completedRenderKey,
        finishedAt: new Date(),
      },
    });
    // A second job can be queued after the first one reaches a terminal state.
    const activeJob = await createProjectRenderJob(projectId);
    await prisma.renderJob.update({
      where: { id: activeJob.id },
      data: {
        status: "RENDERING",
        progress: 42,
        attemptCount: 1,
        workerLeaseId: activeLeaseId,
        startedAt: new Date(),
      },
    });

    const activeRenderKey = renderAttemptStorageKey(activeJob.id, activeLeaseId);
    const assetPath = resolve(env.MEDIA_LOCAL_DIRECTORY, assetStorageKey);
    const completedRenderPath = resolve(env.RENDER_OUTPUT_DIRECTORY, completedRenderKey);
    const activeRenderPath = resolve(env.RENDER_OUTPUT_DIRECTORY, activeRenderKey);
    filesToClean.push(assetPath, completedRenderPath, activeRenderPath);

    await mkdir(resolve(assetPath, ".."), { recursive: true });
    await mkdir(resolve(completedRenderPath, ".."), { recursive: true });
    await mkdir(resolve(activeRenderPath, ".."), { recursive: true });
    await Promise.all([
      writeFile(assetPath, Buffer.from("test-media")),
      writeFile(completedRenderPath, Buffer.from("completed-mp4")),
      writeFile(activeRenderPath, Buffer.from("active-mp4")),
    ]);

    const result = await permanentlyDeleteProject(projectId);
    assert.equal(result.projectId, projectId);
    assert.equal(result.deletedAssets, 1);
    assert.equal(result.deletedRenderJobs, 2);
    assert.equal(result.cleanupFailures, 0);

    assert.equal(await prisma.project.findUnique({ where: { id: projectId } }), null);
    assert.equal(await prisma.mediaAsset.findUnique({ where: { id: asset.id } }), null);
    assert.equal(await prisma.projectVersion.count({ where: { projectId } }), 0);
    assert.equal(await prisma.renderJob.count({ where: { projectId } }), 0);
    assert.equal(await prisma.sceneAsset.count({ where: { sceneId: project.scenes[0]!.id } }), 0);

    for (const filePath of filesToClean) {
      await assert.rejects(() => stat(filePath));
    }
  } finally {
    await Promise.all(filesToClean.map((filePath) => rm(filePath, { force: true }).catch(() => undefined)));
    if (projectId) await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});


test("persists background music settings and includes the track in render manifests", async () => {
  await prisma.$connect();
  const title = "background-music-" + randomUUID();
  const storageKey = "audios/background-music-" + randomUUID() + ".wav";
  const effectStorageKey = "audios/sfx-impact-" + randomUUID() + ".wav";
  let projectId: string | undefined;
  let musicAssetId: string | undefined;
  let effectAssetId: string | undefined;

  try {
    const project = await createProject(createProjectInputSchema.parse({
      title,
      aspectRatio: "9:16",
      scenes: [{
        title: "Opening",
        headline: "A CLEAR STORY",
        narration: "Keep the voice clear above the music.",
        visualType: "KINETIC_TYPOGRAPHY",
        durationSeconds: 5,
      }],
    }));
    projectId = project.id;

    const musicAsset = await prisma.mediaAsset.create({
      data: {
        projectId,
        type: "AUDIO",
        originalName: "licensed-background-music.wav",
        storageKey,
        mimeType: "audio/wav",
        sizeBytes: BigInt(1024),
        checksumSha256: "e".repeat(64),
        durationSeconds: 30,
        metadata: {
          source: { license: "CC0", sourceUrl: "https://example.com/music" },
        },
      },
    });
    musicAssetId = musicAsset.id;

    const effectAsset = await prisma.mediaAsset.create({
      data: {
        projectId,
        type: "AUDIO",
        originalName: "impact-whoosh.wav",
        storageKey: effectStorageKey,
        mimeType: "audio/wav",
        sizeBytes: BigInt(512),
        checksumSha256: "f".repeat(64),
        durationSeconds: 2,
      },
    });
    effectAssetId = effectAsset.id;

    const updated = await updateProject(projectId, updateProjectInputSchema.parse({
      expectedVersion: 1,
      backgroundMusicAssetId: musicAsset.id,
      backgroundMusicVolume: 0.14,
      backgroundMusicFadeInSeconds: 1,
      backgroundMusicFadeOutSeconds: 2,
      audioLayers: [{
        id: "impact-whoosh-one",
        assetId: effectAsset.id,
        kind: "SFX",
        startSeconds: 0.8,
        durationSeconds: 1.2,
        volume: 0.64,
        fadeInSeconds: 0.05,
        fadeOutSeconds: 0.2,
      }],
    }));
    assert.equal(updated.backgroundMusicAssetId, musicAsset.id);
    assert.equal(updated.backgroundMusicVolume, 0.14);
    assert.equal(updated.backgroundMusicFadeInSeconds, 1);
    assert.equal(updated.backgroundMusicFadeOutSeconds, 2);
    assert.deepEqual(updated.audioLayers, [{
      id: "impact-whoosh-one",
      assetId: effectAsset.id,
      kind: "SFX",
      startSeconds: 0.8,
      durationSeconds: 1.2,
      volume: 0.64,
      fadeInSeconds: 0.05,
      fadeOutSeconds: 0.2,
    }]);

    const job = await createProjectRenderJob(projectId);
    const storedJob = await prisma.renderJob.findUniqueOrThrow({
      where: { id: job.id },
      select: { manifest: true },
    });
    const manifest = renderManifestSchema.parse(storedJob.manifest);
    assert.deepEqual(manifest.musicTrack, {
      storageKey,
      mimeType: "audio/wav",
      volume: 0.14,
      fadeInSeconds: 1,
      fadeOutSeconds: 2,
    });
    assert.deepEqual(manifest.audioLayers, [{
      id: "impact-whoosh-one",
      storageKey: effectStorageKey,
      mimeType: "audio/wav",
      kind: "SFX",
      startSeconds: 0.8,
      durationSeconds: 1.2,
      volume: 0.64,
      fadeInSeconds: 0.05,
      fadeOutSeconds: 0.2,
    }]);

    await assert.rejects(
      () => updateProject(projectId!, updateProjectInputSchema.parse({
        expectedVersion: 2,
        scenes: [{
          title: "Opening",
          headline: "A CLEAR STORY",
          narration: "Keep the voice clear above the music.",
          visualType: "KINETIC_TYPOGRAPHY",
          durationSeconds: 5,
          assetIds: [effectAsset.id],
        }],
      })),
      (error: unknown) => error instanceof AppError && error.code === "AUDIO_LAYER_ASSET_IN_USE",
    );

    await assert.rejects(
      () => updateProject(projectId!, updateProjectInputSchema.parse({
        expectedVersion: 2,
        scenes: [{
          title: "Opening",
          headline: "A CLEAR STORY",
          narration: "Keep the voice clear above the music.",
          visualType: "KINETIC_TYPOGRAPHY",
          durationSeconds: 5,
          assetIds: [musicAsset.id],
        }],
      })),
      (error: unknown) => error instanceof AppError && error.code === "BACKGROUND_MUSIC_ASSET_IN_USE",
    );
  } finally {
    if (projectId) await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    if (musicAssetId) await prisma.mediaAsset.delete({ where: { id: musicAssetId } }).catch(() => undefined);
    if (effectAssetId) await prisma.mediaAsset.delete({ where: { id: effectAssetId } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});
