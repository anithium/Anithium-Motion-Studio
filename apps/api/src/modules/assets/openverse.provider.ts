import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { AppError } from "../../errors/app-error.js";
import { matchesFileSignature } from "./file-signature.js";

export type OpenverseLicense = "PDM" | "CC0" | "CC_BY" | "CC_BY_SA";

export type OpenverseImageCandidate = {
  id: string;
  title: string;
  creator: string;
  mediaUrl: string;
  sourceUrl: string;
  license: OpenverseLicense;
  licenseUrl: string;
  width: number;
  height: number;
};

const LICENSE_MAP: Record<string, OpenverseLicense> = {
  pdm: "PDM",
  cc0: "CC0",
  by: "CC_BY",
  "by-sa": "CC_BY_SA",
};

const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    if (!parsed.hostname || parsed.hostname === "localhost") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function getLicense(value: unknown): OpenverseLicense | null {
  if (typeof value !== "string") return null;
  return LICENSE_MAP[value.toLowerCase()] ?? null;
}

/** Normalize and rank API results; non-commercial and no-derivatives licenses are excluded. */
export function normalizeOpenverseImages(payload: unknown): OpenverseImageCandidate[] {
  if (!isRecord(payload) || !Array.isArray(payload.results)) return [];

  return payload.results.flatMap((entry, index) => {
    if (!isRecord(entry)) return [];
    const license = getLicense(entry.license);
    const mediaUrl = safeHttpsUrl(entry.url);
    const sourceUrl = safeHttpsUrl(entry.foreign_landing_url);
    const width = typeof entry.width === "number" ? entry.width : 0;
    const height = typeof entry.height === "number" ? entry.height : 0;
    const licenseUrl = safeHttpsUrl(entry.license_url);
    if (!license || !mediaUrl || !sourceUrl || !licenseUrl || width < 480 || height < 480) return [];

    const id = typeof entry.id === "string" ? entry.id.slice(0, 160) : "openverse-" + index;
    const title = typeof entry.title === "string" && entry.title.trim()
      ? entry.title.trim().slice(0, 180)
      : "Untitled image";
    const creator = typeof entry.creator === "string" && entry.creator.trim()
      ? entry.creator.trim().slice(0, 160)
      : "Unknown creator";

    return [{ id, title, creator, mediaUrl, sourceUrl, license, licenseUrl, width, height }];
  }).sort((left, right) => {
    const targetRatio = 9 / 16;
    const ratioScore = (item: OpenverseImageCandidate) =>
      1 - Math.min(Math.abs(item.width / item.height - targetRatio), 1);
    const resolutionScore = (item: OpenverseImageCandidate) =>
      Math.min((item.width * item.height) / (1080 * 1920), 1);
    const leftScore = ratioScore(left) * 0.7 + resolutionScore(left) * 0.3;
    const rightScore = ratioScore(right) * 0.7 + resolutionScore(right) * 0.3;
    return rightScore - leftScore;
  });
}

export async function searchOpenverseImages(
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OpenverseImageCandidate[]> {
  const normalizedQuery = query.trim().replace(/\s+/g, " ").slice(0, 100);
  if (normalizedQuery.length < 2) return [];

  const params = new URLSearchParams({
    q: normalizedQuery,
    page_size: "12",
    license: "cc0,by,by-sa,pdm",
    license_type: "commercial",
    mature: "false",
  });

  let response: Response;
  try {
    response = await fetchImpl("https://api.openverse.org/v1/images/?" + params.toString(), {
      headers: { Accept: "application/json", "User-Agent": "ANITHIUM-Motion-Studio/0.1" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError(502, "ASSET_DISCOVERY_UNAVAILABLE", "The licensed media search service could not be reached. Please try again.");
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new AppError(503, "ASSET_DISCOVERY_RATE_LIMITED", "The media search service is temporarily rate-limited. Please retry shortly.");
    }
    throw new AppError(502, "ASSET_DISCOVERY_FAILED", "The licensed media search service returned an error.");
  }

  const payload: unknown = await response.json().catch(() => null);
  return normalizeOpenverseImages(payload).slice(0, 8);
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19));
}

function isPrivateIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPrivateIpv4(address);
  if (family !== 6) return true;
  const normalized = address.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice("::ffff:".length);
    return isIP(mapped) === 4 ? isPrivateIpv4(mapped) : true;
  }
  return normalized === "::" || normalized === "::1" ||
    normalized.startsWith("fc") || normalized.startsWith("fd") ||
    /^fe[89ab]/.test(normalized) || normalized.startsWith("ff");
}

async function assertPublicHttpsUrl(value: string, lookupImpl: typeof lookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AppError(422, "ASSET_SOURCE_URL_INVALID", "The discovered asset has an invalid download URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new AppError(422, "ASSET_SOURCE_URL_BLOCKED", "Only public HTTPS media URLs are allowed.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new AppError(422, "ASSET_SOURCE_URL_BLOCKED", "Private network destinations are not allowed.");
  }

  const directFamily = isIP(hostname);
  if (directFamily > 0) {
    if (isPrivateIp(hostname)) {
      throw new AppError(422, "ASSET_SOURCE_URL_BLOCKED", "Private network destinations are not allowed.");
    }
    return url;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookupImpl(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppError(502, "ASSET_SOURCE_DNS_FAILED", "The discovered asset host could not be resolved.");
  }
  if (addresses.length === 0 || addresses.some((entry) => isPrivateIp(entry.address))) {
    throw new AppError(422, "ASSET_SOURCE_URL_BLOCKED", "Private network destinations are not allowed.");
  }
  return url;
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<Buffer> {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > maxBytes) {
    throw new AppError(413, "ASSET_DOWNLOAD_TOO_LARGE", "The discovered image exceeds the 25 MB media limit.");
  }
  if (!response.body) throw new AppError(502, "ASSET_DOWNLOAD_EMPTY", "The discovered image returned an empty response.");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new AppError(413, "ASSET_DOWNLOAD_TOO_LARGE", "The discovered image exceeds the 25 MB media limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
}

export type DownloadedOpenverseImage = { buffer: Buffer; mimeType: ImageMimeType };

export type OpenverseDownloadOptions = {
  fetchImpl?: typeof fetch;
  lookupImpl?: typeof lookup;
};

export async function downloadOpenverseImage(
  sourceUrl: string,
  options: OpenverseDownloadOptions = {},
): Promise<DownloadedOpenverseImage> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const lookupImpl = options.lookupImpl ?? lookup;
  let currentUrl = sourceUrl;
  let response: Response | undefined;

  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    const validatedUrl = await assertPublicHttpsUrl(currentUrl, lookupImpl);
    try {
      response = await fetchImpl(validatedUrl.toString(), {
        redirect: "manual",
        headers: { Accept: "image/jpeg,image/png,image/webp,image/gif" },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new AppError(502, "ASSET_DOWNLOAD_FAILED", "The discovered image could not be downloaded.");
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirectCount === 3) {
        throw new AppError(502, "ASSET_REDIRECT_INVALID", "The discovered image returned an invalid redirect.");
      }
      currentUrl = new URL(location, validatedUrl).toString();
      continue;
    }
    break;
  }

  if (!response?.ok) {
    throw new AppError(502, "ASSET_DOWNLOAD_FAILED", "The discovered image could not be downloaded.");
  }

  const mimeType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (!mimeType || !(IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new AppError(415, "ASSET_IMAGE_TYPE_UNSUPPORTED", "The discovered file is not a supported image format.");
  }

  const buffer = await readLimitedBody(response, 25 * 1024 * 1024);
  if (buffer.length === 0 || !matchesFileSignature(mimeType, buffer.subarray(0, 16))) {
    throw new AppError(415, "ASSET_IMAGE_SIGNATURE_INVALID", "The downloaded image content does not match its declared file type.");
  }

  return { buffer, mimeType: mimeType as ImageMimeType };
}
