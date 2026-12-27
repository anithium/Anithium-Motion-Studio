import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { Express } from "express";
import type { ProjectVoiceoverAlignment } from "@anithium/shared";
import type { Prisma } from "../../generated/prisma/client.js";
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

/** Remove media bytes after the owning database records have been deleted. */
export async function removeStoredAssetFiles(storageKeys: string[]): Promise<string[]> {
  const failures: string[] = [];
  await Promise.all(storageKeys.map(async (storageKey) => {
    try {
      await rm(safeStoragePath(storageKey), { force: true });
    } catch (error) {
      console.error("Unable to remove project media file:", storageKey, error);
      failures.push(storageKey);
    }
  }));
  return failures;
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
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
}) {
  return {
    ...asset,
    sizeBytes: Number(asset.sizeBytes),
  };
}

export type WavAudioInfo = {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataBytes: number;
  durationSeconds: number;
};

/**
 * Validate the complete PCM WAV returned by Gemini's unary TTS API.
 * A RIFF/WAVE marker alone does not prove the file contains usable samples.
 */
export function inspectPcmWav(audioBuffer: Buffer): WavAudioInfo {
  const invalid = () => new AppError(
    502,
    "GENERATED_AUDIO_INVALID",
    "Gemini returned an invalid or incomplete PCM WAV file. Please regenerate the voiceover.",
  );

  if (
    audioBuffer.length < 44 ||
    audioBuffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
    audioBuffer.subarray(8, 12).toString("ascii") !== "WAVE"
  ) {
    throw invalid();
  }

  const declaredFileSize = audioBuffer.readUInt32LE(4) + 8;
  if (declaredFileSize > audioBuffer.length || declaredFileSize < 44) {
    throw invalid();
  }

  let formatCode: number | undefined;
  let channels: number | undefined;
  let sampleRate: number | undefined;
  let byteRate: number | undefined;
  let blockAlign: number | undefined;
  let bitsPerSample: number | undefined;
  let dataBytes: number | undefined;

  let offset = 12;
  while (offset + 8 <= declaredFileSize) {
    const chunkId = audioBuffer.subarray(offset, offset + 4).toString("ascii");
    const chunkSize = audioBuffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;

    if (chunkEnd > declaredFileSize) throw invalid();

    if (chunkId === "fmt ") {
      if (chunkSize < 16) throw invalid();
      formatCode = audioBuffer.readUInt16LE(chunkStart);
      channels = audioBuffer.readUInt16LE(chunkStart + 2);
      sampleRate = audioBuffer.readUInt32LE(chunkStart + 4);
      byteRate = audioBuffer.readUInt32LE(chunkStart + 8);
      blockAlign = audioBuffer.readUInt16LE(chunkStart + 12);
      bitsPerSample = audioBuffer.readUInt16LE(chunkStart + 14);
    } else if (chunkId === "data") {
      dataBytes = chunkSize;
    }

    offset = chunkEnd + (chunkSize % 2);
  }

  if (
    formatCode !== 1 ||
    channels !== 1 ||
    sampleRate !== 24000 ||
    bitsPerSample !== 16 ||
    byteRate !== 48000 ||
    blockAlign !== 2 ||
    dataBytes === undefined ||
    dataBytes <= 0 ||
    dataBytes % blockAlign !== 0
  ) {
    throw invalid();
  }

  const durationSeconds = dataBytes / byteRate;
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0.15) {
    throw new AppError(
      502,
      "GENERATED_AUDIO_EMPTY",
      "Gemini returned a WAV file without a usable speech track. Please retry the voiceover.",
    );
  }

  return { sampleRate, channels, bitsPerSample, dataBytes, durationSeconds };
}

export type AssetSourceMetadata = {
  license: "UNVERIFIED" | "ORIGINAL" | "AI_GENERATED" | "PDM" | "CC0" | "CC_BY" | "CC_BY_SA" | "OPENVERSE" | "PEXELS" | "PIXABAY" | "MIXKIT" | "OTHER_PERMISSION";
  sourceUrl?: string;
  attribution?: string;
  licenseUrl?: string;
  provider?: string;
  model?: string;
};

export async function createProjectAsset(
  projectId: string,
  file: Express.Multer.File,
  sourceMetadata: AssetSourceMetadata = { license: "UNVERIFIED" },
) {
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
        metadata: {
          source: {
            origin: "USER_UPLOAD",
            license: sourceMetadata.license,
            ...(sourceMetadata.sourceUrl ? { sourceUrl: sourceMetadata.sourceUrl } : {}),
            ...(sourceMetadata.attribution ? { attribution: sourceMetadata.attribution } : {}),
            ...(sourceMetadata.licenseUrl ? { licenseUrl: sourceMetadata.licenseUrl } : {}),
          },
        },
      },
    });

    return toAssetResponse(asset);
  } catch (error) {
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Persist an image/video/audio buffer acquired from a trusted provider.
 * The same media signature and size checks as manual uploads are applied.
 */
export async function createProjectAssetFromBuffer(
  projectId: string,
  originalName: string,
  mimeType: string,
  buffer: Buffer,
  sourceMetadata: AssetSourceMetadata,
) {
  const specification = supportedAssetTypes[mimeType];
  if (!specification) {
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "The acquired media type is not supported.");
  }
  if (buffer.length <= 0 || buffer.length > specification.maxBytes) {
    throw new AppError(413, "ASSET_SIZE_INVALID", "The acquired media file is empty or exceeds its supported size limit.");
  }
  if (!matchesFileSignature(mimeType, buffer.subarray(0, 16))) {
    throw new AppError(415, "FILE_SIGNATURE_INVALID", "The acquired file contents do not match the declared media type.");
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: { id: true },
  });
  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  const checksumSha256 = createHash("sha256").update(buffer).digest("hex");
  const storageKey = specification.assetType.toLowerCase() + "s/" + randomUUID() + specification.extension;
  const destination = safeStoragePath(storageKey);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, buffer, { flag: "wx" });

  try {
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId,
        type: specification.assetType,
        originalName: sanitizeOriginalFilename(originalName),
        storageKey,
        mimeType,
        sizeBytes: BigInt(buffer.length),
        checksumSha256,
        metadata: {
          source: {
            origin: "AUTO_ACQUIRED",
            license: sourceMetadata.license,
            ...(sourceMetadata.sourceUrl ? { sourceUrl: sourceMetadata.sourceUrl } : {}),
            ...(sourceMetadata.attribution ? { attribution: sourceMetadata.attribution } : {}),
            ...(sourceMetadata.licenseUrl ? { licenseUrl: sourceMetadata.licenseUrl } : {}),
            ...(sourceMetadata.provider ? { provider: sourceMetadata.provider } : {}),
            ...(sourceMetadata.model ? { model: sourceMetadata.model } : {}),
          },
        },
      },
    });
    return toAssetResponse(asset);
  } catch (error) {
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Persists a Gemini-generated WAV file and attaches it as the scene's single
 * audio track. The scene update and immutable project snapshot are committed
 * together so that the renderer always sees a consistent project version.
 */
export async function createSceneAudioAsset(
  projectId: string,
  sceneId: string,
  narration: string,
  audioBuffer: Buffer,
  metadata: { model: string; voice: string; style: string },
) {
  const specification = supportedAssetTypes["audio/wav"];
  if (!specification || audioBuffer.length <= 44 || audioBuffer.length > specification.maxBytes) {
    throw new AppError(413, "GENERATED_AUDIO_SIZE_INVALID", "The generated audio is empty or exceeds the supported size limit.");
  }

  if (!matchesFileSignature("audio/wav", audioBuffer.subarray(0, 16))) {
    throw new AppError(502, "GENERATED_AUDIO_INVALID", "Gemini returned an audio file that is not a valid WAV container.");
  }
  const audioInfo = inspectPcmWav(audioBuffer);

  const storageKey = "audios/" + randomUUID() + ".wav";
  const destination = safeStoragePath(storageKey);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, audioBuffer, { flag: "wx" });

  try {
    const asset = await prisma.$transaction(async (transaction) => {
      const lockedProject = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Project"
        WHERE "id" = ${projectId} AND "archivedAt" IS NULL
        FOR UPDATE
      `;

      if (lockedProject.length === 0) {
        throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
      }

      const scene = await transaction.scene.findFirst({
        where: { id: sceneId, projectId },
        select: { id: true },
      });
      if (!scene) {
        throw new AppError(404, "SCENE_NOT_FOUND", "The requested scene was not found in this project.");
      }

      await transaction.sceneAsset.deleteMany({
        where: { sceneId, asset: { type: "AUDIO" } },
      });

      const checksumSha256 = createHash("sha256").update(audioBuffer).digest("hex");
      const createdAsset = await transaction.mediaAsset.create({
        data: {
          projectId,
          type: "AUDIO",
          originalName: sanitizeOriginalFilename("scene-voiceover-" + sceneId.slice(-8) + ".wav"),
          storageKey,
          mimeType: "audio/wav",
          sizeBytes: BigInt(audioBuffer.length),
          checksumSha256,
          durationSeconds: audioInfo.durationSeconds,
          metadata: {
            provider: "google-gemini",
            model: metadata.model,
            voice: metadata.voice,
            style: metadata.style,
          },
        },
      });

      const nextPosition = await transaction.sceneAsset.count({ where: { sceneId } });
      await transaction.sceneAsset.create({
        data: { sceneId, assetId: createdAsset.id, position: nextPosition },
      });

      await transaction.scene.update({
        where: { id: sceneId },
        data: { narration },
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

      return createdAsset;
    });

    return toAssetResponse(asset);
  } catch (error) {
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Stores one continuous project voiceover as a master audio track. It is not
 * attached to individual scenes; the render manifest references it once.
 */
export async function createProjectVoiceoverAsset(
  projectId: string,
  audioBuffer: Buffer,
  metadata: { model: string; voice: string; style: string; alignment?: ProjectVoiceoverAlignment },
) {
  const specification = supportedAssetTypes["audio/wav"];
  if (!specification || audioBuffer.length <= 44 || audioBuffer.length > specification.maxBytes) {
    throw new AppError(413, "GENERATED_AUDIO_SIZE_INVALID", "The generated voiceover is empty or exceeds the supported size limit.");
  }
  if (!matchesFileSignature("audio/wav", audioBuffer.subarray(0, 16))) {
    throw new AppError(502, "GENERATED_AUDIO_INVALID", "Gemini returned an invalid WAV container.");
  }
  const audioInfo = inspectPcmWav(audioBuffer);

  const storageKey = "audios/" + randomUUID() + ".wav";
  const destination = safeStoragePath(storageKey);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, audioBuffer, { flag: "wx" });

  try {
    const asset = await prisma.$transaction(async (transaction) => {
      const lockedProject = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Project"
        WHERE "id" = ${projectId} AND "archivedAt" IS NULL
        FOR UPDATE
      `;
      if (lockedProject.length === 0) {
        throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
      }

      await transaction.mediaAsset.updateMany({
        where: {
          projectId,
          type: "AUDIO",
          deletedAt: null,
          originalName: { startsWith: "project-voiceover-" },
        },
        data: { deletedAt: new Date() },
      });

      const createdAsset = await transaction.mediaAsset.create({
        data: {
          projectId,
          type: "AUDIO",
          originalName: sanitizeOriginalFilename("project-voiceover-" + projectId.slice(-8) + ".wav"),
          storageKey,
          mimeType: "audio/wav",
          sizeBytes: BigInt(audioBuffer.length),
          checksumSha256: createHash("sha256").update(audioBuffer).digest("hex"),
          durationSeconds: audioInfo.durationSeconds,
          metadata: {
            provider: "google-gemini",
            scope: "PROJECT_VOICEOVER",
            model: metadata.model,
            voice: metadata.voice,
            style: metadata.style,
            ...(metadata.alignment ? { alignment: metadata.alignment as Prisma.InputJsonValue } : {}),
          },
        },
      });

      await transaction.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
      const snapshotProject = await transaction.project.findUniqueOrThrow({
        where: { id: projectId },
        include: {
          scenes: {
            orderBy: { position: "asc" },
            include: {
              assets: {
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
          snapshot: JSON.parse(JSON.stringify(snapshotProject)) as Prisma.InputJsonValue,
        },
      });
      return createdAsset;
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

  const [sceneReferences, backgroundMusicReferences, audioLayerReferences] = await Promise.all([
    prisma.sceneAsset.count({ where: { assetId } }),
    prisma.project.count({ where: { backgroundMusicAssetId: assetId } }),
    prisma.$queryRaw<Array<{ references: bigint }>>`
      SELECT COUNT(*)::bigint AS "references"
      FROM "Project" AS project
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(project."audioLayers", '[]'::jsonb)) AS layer
      WHERE layer->>'assetId' = ${assetId}
    `.then((rows) => Number(rows[0]?.references ?? 0)),
  ]);

  if (backgroundMusicReferences > 0) {
    throw new AppError(
      409,
      "ASSET_IN_USE",
      "This audio asset is selected as project background music. Remove it from Audio Studio before deleting it.",
      { backgroundMusicReferences },
    );
  }

  if (audioLayerReferences > 0) {
    throw new AppError(
      409,
      "ASSET_IN_USE",
      "This audio asset is used by one or more SFX/ambience layers. Remove those layers from Audio Studio before deleting it.",
      { audioLayerReferences },
    );
  }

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
