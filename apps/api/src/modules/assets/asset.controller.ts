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

export function parseAssetSourceMetadata(body: unknown): assetService.AssetSourceMetadata {
  const input = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const allowed = ["UNVERIFIED", "ORIGINAL", "PDM", "CC0", "CC_BY", "CC_BY_SA", "OPENVERSE", "PEXELS", "PIXABAY", "MIXKIT", "OTHER_PERMISSION"] as const;
  const rawLicense = typeof input.license === "string" ? input.license : "UNVERIFIED";
  if (!allowed.includes(rawLicense as typeof allowed[number])) {
    throw new AppError(400, "ASSET_LICENSE_INVALID", "Choose a supported asset licence value.");
  }

  const sourceUrl = typeof input.sourceUrl === "string" ? input.sourceUrl.trim() : "";
  if (sourceUrl) {
    if (sourceUrl.length > 500) throw new AppError(400, "ASSET_SOURCE_URL_INVALID", "The source URL is too long.");
    let parsed: URL;
    try { parsed = new URL(sourceUrl); } catch {
      throw new AppError(400, "ASSET_SOURCE_URL_INVALID", "Enter a valid source URL.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new AppError(400, "ASSET_SOURCE_URL_INVALID", "Only HTTP and HTTPS source URLs are allowed.");
    }
  }

  const licenseUrl = typeof input.licenseUrl === "string" ? input.licenseUrl.trim() : "";
  if (licenseUrl) {
    if (licenseUrl.length > 500) throw new AppError(400, "ASSET_LICENSE_URL_INVALID", "The licence URL is too long.");
    let parsed: URL;
    try { parsed = new URL(licenseUrl); } catch {
      throw new AppError(400, "ASSET_LICENSE_URL_INVALID", "Enter a valid licence URL.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new AppError(400, "ASSET_LICENSE_URL_INVALID", "Only HTTP and HTTPS licence URLs are allowed.");
    }
  }

  const attribution = typeof input.attribution === "string" ? input.attribution.trim() : "";
  if (attribution.length > 300) {
    throw new AppError(400, "ASSET_ATTRIBUTION_INVALID", "Attribution text must be 300 characters or fewer.");
  }

  return {
    license: rawLicense as assetService.AssetSourceMetadata["license"],
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(attribution ? { attribution } : {}),
    ...(licenseUrl ? { licenseUrl } : {}),
  };
}

export const uploadProjectAsset: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  if (!request.file) {
    throw new AppError(400, "FILE_REQUIRED", "Choose a file to upload.");
  }

  try {
    const sourceMetadata = parseAssetSourceMetadata(request.body);
    const asset = await assetService.createProjectAsset(projectId, request.file, sourceMetadata);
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

export type SingleByteRange = { start: number; end: number };

/** Parse a single HTTP byte range. Undefined means no Range header; null means invalid. */
export function parseSingleByteRange(
  header: string | undefined,
  size: number,
): SingleByteRange | null | undefined {
  if (!header) return undefined;
  if (!Number.isSafeInteger(size) || size <= 0) return null;

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const startText = match[1] ?? "";
  const endText = match[2] ?? "";
  if (!startText && !endText) return null;

  if (!startText) {
    const suffixLength = Number(endText);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    return {
      start: Math.max(0, size - suffixLength),
      end: size - 1,
    };
  }

  const start = Number(startText);
  const requestedEnd = endText ? Number(endText) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(requestedEnd) ||
    start < 0 ||
    requestedEnd < start ||
    start >= size
  ) {
    return null;
  }

  return { start, end: Math.min(requestedEnd, size - 1) };
}

async function streamAsset(request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1], inline: boolean) {
  const assetId = parseId(request.params.assetId, "asset ID");
  const result = await assetService.getAssetFile(assetId);
  const size = result.asset.sizeBytes;
  const range = parseSingleByteRange(request.headers.range, size);

  response.setHeader("Content-Type", result.asset.mimeType);
  response.setHeader("Accept-Ranges", "bytes");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader(
    "Content-Disposition",
    (inline ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(result.downloadName),
  );

  if (range === null) {
    response.status(416);
    response.setHeader("Content-Range", `bytes */${size}`);
    response.end();
    return;
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? size - 1;
  response.setHeader("Content-Length", String(end - start + 1));

  if (range) {
    response.status(206);
    response.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  } else {
    response.status(200);
  }

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const stream = createReadStream(result.filePath, { start, end });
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
