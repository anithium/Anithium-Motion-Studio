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
