import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { Express } from "express";
import { prisma } from "../../infrastructure/database/prisma.js";
import { AppError } from "../../errors/app-error.js";
import { env } from "../../config/env.js";
import {
  matchesFileSignature,
  sanitizeOriginalFilename,
  supportedAssetTypes,
} from "./file-signature.js";

const mediaRoot = resolve(env.MEDIA_LOCAL_DIRECTORY);

function safeStoragePath(storageKey: string): string {
  const path = resolve(mediaRoot, storageKey);
  const pathFromRoot = relative(mediaRoot, path);

  if (
    pathFromRoot === "" ||
    pathFromRoot.startsWith("..") ||
    pathFromRoot.includes(sep + "..") ||
    isAbsolute(pathFromRoot)
  ) {
    throw new AppError(500, "MEDIA_PATH_INVALID", "The media storage path is invalid.");
  }

  return path;
}

async function readFileHeader(filePath: string): Promise<Buffer> {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(16);
    const result = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, result.bytesRead);
  } finally {
    await handle.close();
  }
}

async function calculateSha256(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

function toAssetResponse(asset: {
  id: string;
  projectId: string | null;
  type: string;
  originalName: string;
  mimeType: string;
  sizeBytes: bigint;
  checksumSha256: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  createdAt: Date;
}) {
  return {
    ...asset,
    sizeBytes: Number(asset.sizeBytes),
  };
}

export async function createProjectAsset(projectId: string, file: Express.Multer.File) {
  const specification = supportedAssetTypes[file.mimetype];

  if (!specification) {
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "This file type is not supported.");
  }

  if (file.size <= 0 || file.size > specification.maxBytes) {
    throw new AppError(413, "ASSET_SIZE_INVALID", "The uploaded file is empty or exceeds the size limit for this type.");
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: { id: true },
  });

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  const header = await readFileHeader(file.path);
  if (!matchesFileSignature(file.mimetype, header)) {
    throw new AppError(415, "FILE_SIGNATURE_INVALID", "The file contents do not match the declared media type.");
  }

  const checksumSha256 = await calculateSha256(file.path);
  const category = specification.assetType.toLowerCase() + "s";
  const storageKey = category + "/" + randomUUID() + specification.extension;
  const destination = safeStoragePath(storageKey);

  await mkdir(dirname(destination), { recursive: true });
  await rename(file.path, destination);

  try {
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId,
        type: specification.assetType,
        originalName: sanitizeOriginalFilename(file.originalname),
        storageKey,
        mimeType: file.mimetype,
        sizeBytes: BigInt(file.size),
        checksumSha256,
      },
    });

    return toAssetResponse(asset);
  } catch (error) {
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function listProjectAssets(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: { id: true },
  });

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  const assets = await prisma.mediaAsset.findMany({
    where: { projectId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return assets.map(toAssetResponse);
}

export async function getAssetFile(assetId: string) {
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null },
  });

  if (!asset) {
    throw new AppError(404, "ASSET_NOT_FOUND", "The requested media asset was not found.");
  }

  const filePath = safeStoragePath(asset.storageKey);

  try {
    const fileStats = await stat(filePath);
    if (!fileStats.isFile()) throw new Error("Not a regular file");
  } catch {
    throw new AppError(404, "ASSET_FILE_NOT_FOUND", "The media file is missing from local storage.");
  }

  return {
    asset: toAssetResponse(asset),
    filePath,
    downloadName: basename(asset.originalName),
  };
}

export async function deleteAsset(assetId: string) {
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null },
  });

  if (!asset) {
    throw new AppError(404, "ASSET_NOT_FOUND", "The requested media asset was not found.");
  }

  const sceneReferences = await prisma.sceneAsset.count({
    where: { assetId },
  });

  if (sceneReferences > 0) {
    throw new AppError(
      409,
      "ASSET_IN_USE",
      "Remove this image from its scenes before deleting the asset.",
      { sceneReferences },
    );
  }

  const updated = await prisma.mediaAsset.update({
    where: { id: assetId },
    data: { deletedAt: new Date() },
  });

  const filePath = safeStoragePath(asset.storageKey);
  await rm(filePath, { force: true }).catch((error: unknown) => {
    console.error("Unable to remove deleted asset file:", error);
  });

  return toAssetResponse(updated);
}
