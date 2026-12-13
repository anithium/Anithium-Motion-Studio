import { notifyWorkspaceAuthExpired } from "./authorization";
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

export type RenderJobStatus = "QUEUED" | "RENDERING" | "COMPLETED" | "FAILED" | "CANCELLED";

export type RenderJobSummary = {
  id: string;
  projectId: string;
  status: RenderJobStatus;
  progress: number;
  outputStorageKey: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attemptCount: number;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ApiErrorPayload = {
  error?: { message?: string };
};

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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
    throw new Error("Cannot connect to the Motion Studio API.");
  }

  notifyWorkspaceAuthExpired(response);
  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload & Record<string, unknown>;
  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Request failed with status ${response.status}.`);
  }
  return payload as T;
}

export async function createProjectRenderJob(projectId: string): Promise<RenderJobSummary> {
  const result = await apiRequest<{ data: RenderJobSummary }>(
    `/projects/${encodeURIComponent(projectId)}/render-jobs`,
    { method: "POST" },
  );
  return result.data;
}

export async function listProjectRenderJobs(projectId: string): Promise<RenderJobSummary[]> {
  const result = await apiRequest<{ data: RenderJobSummary[] }>(
    `/projects/${encodeURIComponent(projectId)}/render-jobs`,
  );
  return result.data;
}

export function getRenderDownloadUrl(renderJobId: string): string {
  return `${API_BASE_URL}/render-jobs/${encodeURIComponent(renderJobId)}/download`;
}

export function getRenderPreviewUrl(renderJobId: string): string {
  return `${API_BASE_URL}/render-jobs/${encodeURIComponent(renderJobId)}/preview`;
}

export async function cancelProjectRenderJob(renderJobId: string): Promise<RenderJobSummary> {
  const result = await apiRequest<{ data: RenderJobSummary }>(
    `/render-jobs/${encodeURIComponent(renderJobId)}/cancel`,
    { method: "POST" },
  );
  return result.data;
}
