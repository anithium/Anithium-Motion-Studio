import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import type { Express } from "express";
import { prisma } from "../../infrastructure/database/prisma.js";
import { createProject } from "../projects/project.service.js";
import { createProjectInputSchema } from "@anithium/shared";
import {
  createProjectAsset,
  deleteAsset,
  getAssetFile,
} from "./asset-storage.service.js";

test("media storage validates content, records metadata and removes soft-deleted files", async () => {
  await prisma.$connect();

  const projectTitle = "asset-integration-" + randomUUID();
  let projectId: string | undefined;
  let assetId: string | undefined;
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "anithium-asset-test-"));
  const temporaryFile = join(temporaryDirectory, "upload.tmp");

  try {
    const project = await createProject(createProjectInputSchema.parse({
      title: projectTitle,
      aspectRatio: "9:16",
    }));
    projectId = project.id;

    const pngBytes = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("asset-fixture"),
    ]);
    await writeFile(temporaryFile, pngBytes);

    const upload = {
      fieldname: "file",
      originalname: "../../branding/brand-mark.png",
      encoding: "7bit",
      mimetype: "image/png",
      size: pngBytes.length,
      destination: temporaryDirectory,
      filename: basename(temporaryFile),
      path: temporaryFile,
      buffer: pngBytes,
    } as Express.Multer.File;

    const asset = await createProjectAsset(project.id, upload);
    assetId = asset.id;

    assert.equal(asset.type, "IMAGE");
    assert.equal(asset.originalName, "brand-mark.png");
    assert.equal(asset.mimeType, "image/png");
    assert.equal(asset.sizeBytes, pngBytes.length);
    assert.equal(asset.checksumSha256?.length, 64);
    const storedRecord = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: asset.id },
      select: { storageKey: true },
    });
    assert.equal(storedRecord.storageKey.includes(".."), false);

    const stored = await getAssetFile(asset.id);
    assert.deepEqual(await readFile(stored.filePath), pngBytes);

    const deleted = await deleteAsset(asset.id);
    assert.ok(deleted.id);
    await assert.rejects(() => getAssetFile(asset.id!));
  } finally {
    if (assetId) {
      await prisma.mediaAsset.delete({ where: { id: assetId } }).catch(() => undefined);
    }
    if (projectId) {
      await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
    await prisma.$disconnect();
  }
});


test("generated WAV assets attach to a scene and create a versioned project snapshot", async () => {
  await prisma.$connect();

  const projectTitle = "speech-asset-integration-" + randomUUID();
  let projectId: string | undefined;
  let assetId: string | undefined;

  const pcmBytes = 12000;
  const wavBytes = Buffer.alloc(44 + pcmBytes);
  wavBytes.write("RIFF", 0, "ascii");
  wavBytes.writeUInt32LE(wavBytes.length - 8, 4);
  wavBytes.write("WAVE", 8, "ascii");
  wavBytes.write("fmt ", 12, "ascii");
  wavBytes.writeUInt32LE(16, 16);
  wavBytes.writeUInt16LE(1, 20);
  wavBytes.writeUInt16LE(1, 22);
  wavBytes.writeUInt32LE(24000, 24);
  wavBytes.writeUInt32LE(48000, 28);
  wavBytes.writeUInt16LE(2, 32);
  wavBytes.writeUInt16LE(16, 34);
  wavBytes.write("data", 36, "ascii");
  wavBytes.writeUInt32LE(pcmBytes, 40);

  try {
    const project = await createProject(createProjectInputSchema.parse({
      title: projectTitle,
      aspectRatio: "9:16",
      scenes: [{
        title: "Opening",
        narration: "Draft narration",
        visualType: "KINETIC_TYPOGRAPHY",
        durationSeconds: 5,
        assetIds: [],
      }],
    }));
    projectId = project.id;
    const sceneId = project.scenes[0]?.id;
    assert.ok(sceneId);

    const { createSceneAudioAsset } = await import("./asset-storage.service.js");
    const asset = await createSceneAudioAsset(
      project.id,
      sceneId,
      "The updated narration.",
      wavBytes,
      { model: "gemini-3.8-flash-lite-tts", voice: "Kore", style: "clear narration" },
    );
    assetId = asset.id;

    assert.equal(asset.type, "AUDIO");
    assert.equal(asset.mimeType, "audio/wav");
    assert.equal(asset.sizeBytes, wavBytes.length);
    assert.equal(asset.checksumSha256?.length, 64);
    assert.equal(asset.durationSeconds, 0.25);

    const scene = await prisma.scene.findUniqueOrThrow({
      where: { id: sceneId },
      include: { assets: { include: { asset: true } } },
    });
    assert.equal(scene.narration, "The updated narration.");
    assert.equal(scene.assets.length, 1);
    assert.equal(scene.assets[0]?.assetId, asset.id);

    const versions = await prisma.projectVersion.findMany({
      where: { projectId: project.id },
      orderBy: { version: "asc" },
    });
    assert.deepEqual(versions.map((version) => version.version), [1, 2]);

    const stored = await getAssetFile(asset.id);
    assert.deepEqual(await readFile(stored.filePath), wavBytes);
  } finally {
    if (projectId) {
      await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    if (assetId) {
      await deleteAsset(assetId).catch(() => undefined);
      await prisma.mediaAsset.delete({ where: { id: assetId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
});


test("project voiceover is stored once at project level and creates a version snapshot", async () => {
  await prisma.$connect();
  const title = "project-voiceover-test-" + randomUUID();
  let projectId: string | undefined;
  let assetId: string | undefined;
  const pcmBytes = 24000;
  const wav = Buffer.alloc(44 + pcmBytes);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVE", 8, "ascii");
  wav.write("fmt ", 12, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(pcmBytes, 40);

  try {
    const project = await createProject(createProjectInputSchema.parse({
      title,
      aspectRatio: "9:16",
      scenes: [
        { title: "Opening", narration: "First sentence.", visualType: "KINETIC_TYPOGRAPHY", durationSeconds: 5, assetIds: [] },
        { title: "Ending", narration: "Final sentence.", visualType: "DIAGRAM", durationSeconds: 5, assetIds: [] },
      ],
    }));
    projectId = project.id;
    const { createProjectVoiceoverAsset } = await import("./asset-storage.service.js");
    const alignment = {
      version: 1 as const,
      fps: 30,
      scenes: [
        {
          sceneId: project.scenes[0]!.id,
          durationFrames: 7,
          captionSegments: [{ text: "First", startSeconds: 0, endSeconds: 0.12 }],
        },
        {
          sceneId: project.scenes[1]!.id,
          durationFrames: 8,
          captionSegments: [{ text: "Final", startSeconds: 0, endSeconds: 0.13 }],
        },
      ],
    };
    const asset = await createProjectVoiceoverAsset(project.id, wav, {
      model: "gemini-3.8-flash-lite-tts",
      voice: "Iapetus",
      style: "clear Hinglish narration",
      alignment,
    });
    assetId = asset.id;

    assert.equal(asset.type, "AUDIO");
    assert.equal(asset.originalName.startsWith("project-voiceover-"), true);
    assert.equal(asset.durationSeconds, 0.5);
    const storedRecord = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(storedRecord.projectId, project.id);
    assert.deepEqual(
      (storedRecord.metadata as Record<string, unknown>).alignment,
      alignment,
      "Word timing must remain attached to the master voiceover asset.",
    );
    assert.equal(await prisma.sceneAsset.count({ where: { assetId: asset.id } }), 0);
    const versions = await prisma.projectVersion.findMany({ where: { projectId }, orderBy: { version: "asc" } });
    assert.deepEqual(versions.map((version) => version.version), [1, 2]);
    const storedFile = await getAssetFile(asset.id);
    assert.deepEqual(await readFile(storedFile.filePath), wav);
  } finally {
    if (projectId) await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    if (assetId) await prisma.mediaAsset.delete({ where: { id: assetId } }).catch(() => undefined);
    await prisma.$disconnect();
  }
});
