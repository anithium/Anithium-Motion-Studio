import { notifyWorkspaceAuthExpired } from "./authorization";
import type { ProjectVisualLayerInput } from "@anithium/shared";
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

export type ProjectAsset = {
  id: string;
  projectId: string | null;
  type: "IMAGE" | "VIDEO" | "AUDIO" | "FONT" | "OTHER";
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

type ApiErrorPayload = {
  error?: { message?: string };
};

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("Cannot connect to the Motion Studio API.");
  }

  notifyWorkspaceAuthExpired(response);
  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload & Record<string, unknown>;
  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Request failed with status ${response.status}.`);
  }

  return payload as T;
}

export async function listProjectAssets(projectId: string): Promise<ProjectAsset[]> {
  const result = await apiRequest<{ data: ProjectAsset[] }>(
    `/projects/${encodeURIComponent(projectId)}/assets`,
  );
  return result.data;
}

export type AssetSourceMetadata = {
  license: "UNVERIFIED" | "ORIGINAL" | "AI_GENERATED" | "PDM" | "CC0" | "CC_BY" | "CC_BY_SA" | "OPENVERSE" | "PEXELS" | "PIXABAY" | "MIXKIT" | "OTHER_PERMISSION";
  sourceUrl?: string;
  attribution?: string;
  licenseUrl?: string;
  provider?: string;
  model?: string;
};

export type AutoAssetDiscoveryResult = {
  added: Array<{
    sceneId: string;
    sceneTitle: string;
    asset: ProjectAsset;
  }>;
  skipped: Array<{ sceneId: string; sceneTitle: string; reason: string }>;
  provider: string;
  message: string;
};

export async function autoAcquireProjectAssets(projectId: string): Promise<AutoAssetDiscoveryResult> {
  const result = await apiRequest<{ data: AutoAssetDiscoveryResult }>(
    `/projects/${encodeURIComponent(projectId)}/auto-assets`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );
  return result.data;
}

export type AutoVisualLayerGenerationResult = {
  added: Array<{
    sceneId: string;
    sceneTitle: string;
    asset: ProjectAsset;
    layer: ProjectVisualLayerInput;
  }>;
  skipped: Array<{ sceneId: string; sceneTitle: string; reason: string }>;
  generatedCount: number;
  provider: string;
  message: string;
  limitPerRun: number;
};

export async function autoGenerateProjectVisualLayers(projectId: string): Promise<AutoVisualLayerGenerationResult> {
  const result = await apiRequest<{ data: AutoVisualLayerGenerationResult }>(
    `/projects/${encodeURIComponent(projectId)}/auto-visual-layers`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );
  return result.data;
}


export type AutoAudioGenerationResult = {
  music: "generated" | "preserved" | "unavailable";
  sfxCount: number;
  message: string;
  musicSkippedReason?: string;
};

export async function autoGenerateProjectAudio(projectId: string): Promise<AutoAudioGenerationResult> {
  const result = await apiRequest<{ data: AutoAudioGenerationResult }>(
    `/projects/${encodeURIComponent(projectId)}/auto-audio`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );
  return result.data;
}

export async function uploadProjectAsset(
  projectId: string,
  file: File,
  sourceMetadata: AssetSourceMetadata = { license: "UNVERIFIED" },
): Promise<ProjectAsset> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("license", sourceMetadata.license);
  if (sourceMetadata.sourceUrl) formData.append("sourceUrl", sourceMetadata.sourceUrl);
  if (sourceMetadata.attribution) formData.append("attribution", sourceMetadata.attribution);
  if (sourceMetadata.licenseUrl) formData.append("licenseUrl", sourceMetadata.licenseUrl);

  const result = await apiRequest<{ data: ProjectAsset }>(
    `/projects/${encodeURIComponent(projectId)}/assets`,
    {
      method: "POST",
      body: formData,
    },
  );

  return result.data;
}

export async function deleteProjectAsset(assetId: string): Promise<void> {
  await apiRequest<{ data: ProjectAsset }>(
    `/assets/${encodeURIComponent(assetId)}`,
    { method: "DELETE" },
  );
}

export function getAssetContentUrl(assetId: string): string {
  return `${API_BASE_URL}/assets/${encodeURIComponent(assetId)}/content`;
}

export function getAssetDownloadUrl(assetId: string): string {
  return `${API_BASE_URL}/assets/${encodeURIComponent(assetId)}/download`;
}

export function formatAssetSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
