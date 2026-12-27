import type { ProjectAsset } from "./assets";
import { notifyWorkspaceAuthExpired } from "./authorization";
import type {
  CreateProjectInput,
  ProjectAspectRatio,
  ProjectAudioLayerInput,
  ProjectStatusValue,
  ProjectSceneInput,
  ProjectVisualLayerInput,
  UpdateProjectInput,
} from "@anithium/shared";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

export type ProjectScene = {
  id: string;
  position: number;
  title: string;
  headline: string | null;
  body: string | null;
  kicker: string | null;
  narration: string;
  visualType: ProjectSceneInput["visualType"];
  visualBrief: string | null;
  durationSeconds: number;
  accentColor: string | null;
  visualLayers: ProjectVisualLayerInput[];
  assets: Array<{
    id: string;
    sceneId: string;
    assetId: string;
    position: number;
    asset: {
      id: string;
      type: ProjectAsset["type"];
      originalName: string;
      mimeType: string;
      width: number | null;
      height: number | null;
    };
  }>;
};

export type ProjectSummary = {
  id: string;
  title: string;
  description: string | null;
  status: ProjectStatusValue;
  aspectRatio: ProjectAspectRatio;
  visualTemplate: import("@anithium/shared").VisualTemplateId;
  fps: number;
  width: number;
  height: number;
  backgroundMusicAssetId: string | null;
  backgroundMusicVolume: number;
  backgroundMusicFadeInSeconds: number;
  backgroundMusicFadeOutSeconds: number;
  audioLayers: ProjectAudioLayerInput[];
  createdAt: string;
  updatedAt: string;
  _count: {
    scenes: number;
    assets: number;
    renderJobs: number;
  };
};

export type ProjectDetails = ProjectSummary & {
  scenes: ProjectScene[];
  versions: Array<{ version: number; createdAt: string }>;
};

export type ProjectListResult = {
  data: ProjectSummary[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type ApiErrorPayload = {
  error?: {
    message?: string;
  };
};

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      credentials: "include",
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("Cannot connect to the Motion Studio API. Check that the API server is running.");
  }

  notifyWorkspaceAuthExpired(response);
  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload & Record<string, unknown>;

  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Request failed with status ${response.status}.`);
  }

  return payload as T;
}

export async function listProjects(
  options: {
    page: number;
    pageSize: number;
    q?: string;
    status?: ProjectStatusValue;
  },
  signal?: AbortSignal,
): Promise<ProjectListResult> {
  const params = new URLSearchParams({
    page: String(options.page),
    pageSize: String(options.pageSize),
  });

  if (options.q) params.set("q", options.q);
  if (options.status) params.set("status", options.status);

  return apiRequest<ProjectListResult>(`/projects?${params.toString()}`, signal ? { signal } : {});
}

export async function createProject(input: CreateProjectInput): Promise<ProjectDetails> {
  const result = await apiRequest<{ data: ProjectDetails }>("/projects", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.data;
}

export async function getProject(projectId: string, signal?: AbortSignal): Promise<ProjectDetails> {
  const result = await apiRequest<{ data: ProjectDetails }>(
    `/projects/${encodeURIComponent(projectId)}`,
    signal ? { signal } : {},
  );
  return result.data;
}

export async function updateProject(
  projectId: string,
  input: UpdateProjectInput,
): Promise<ProjectDetails> {
  const result = await apiRequest<{ data: ProjectDetails }>(
    `/projects/${encodeURIComponent(projectId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
  return result.data;
}

export async function archiveProject(projectId: string): Promise<void> {
  await apiRequest<{ data: ProjectDetails }>(
    `/projects/${encodeURIComponent(projectId)}/archive`,
    { method: "POST" },
  );
}


export type PermanentProjectDeleteResult = {
  projectId: string;
  deletedAssets: number;
  deletedRenderJobs: number;
  cleanupFailures: number;
};

export async function permanentlyDeleteProject(projectId: string): Promise<PermanentProjectDeleteResult> {
  const result = await apiRequest<{ data: PermanentProjectDeleteResult }>(
    `/projects/${encodeURIComponent(projectId)}`,
    { method: "DELETE" },
  );
  return result.data;
}
