import { createReadStream } from "node:fs";
import type { RequestHandler } from "express";
import { AppError } from "../../errors/app-error.js";
import * as assetService from "./asset-storage.service.js";

function parseId(value: string | string[] | undefined, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 64) {
    throw new AppError(400, "INVALID_ID", "A valid " + label + " is required.");
  }
  return value;
}

export const uploadProjectAsset: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  if (!request.file) {
    throw new AppError(400, "FILE_REQUIRED", "Choose a file to upload.");
  }

  try {
    const asset = await assetService.createProjectAsset(projectId, request.file);
    response.status(201).json({ data: asset });
  } finally {
    // The storage service moves successful files into permanent media storage.
    // Failed validation or database writes leave the temporary upload here.
    const { rm } = await import("node:fs/promises");
    await rm(request.file.path, { force: true }).catch(() => undefined);
  }
};

export const listProjectAssets: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  const assets = await assetService.listProjectAssets(projectId);
  response.status(200).json({ data: assets });
};

async function streamAsset(request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1], inline: boolean) {
  const assetId = parseId(request.params.assetId, "asset ID");
  const result = await assetService.getAssetFile(assetId);

  response.setHeader("Content-Type", result.asset.mimeType);
  response.setHeader("Content-Length", String(result.asset.sizeBytes));
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader(
    "Content-Disposition",
    (inline ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(result.downloadName),
  );

  const stream = createReadStream(result.filePath);
  stream.on("error", (error) => {
    if (!response.headersSent) {
      response.status(500).json({
        error: { code: "ASSET_STREAM_FAILED", message: "Unable to read the media file." },
      });
    } else {
      response.destroy(error);
    }
  });
  stream.pipe(response);
}

export const getAssetContent: RequestHandler = async (request, response) => {
  await streamAsset(request, response, true);
};

export const downloadAsset: RequestHandler = async (request, response) => {
  await streamAsset(request, response, false);
};

export const deleteAsset: RequestHandler = async (request, response) => {
  const assetId = parseId(request.params.assetId, "asset ID");
  const asset = await assetService.deleteAsset(assetId);
  response.status(200).json({ data: asset });
};
