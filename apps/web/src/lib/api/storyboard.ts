import type { GenerateStoryboardInput, GeneratedStoryboard } from "@anithium/shared";
import { notifyWorkspaceAuthExpired } from "./authorization";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";
type StoryboardResponse = { data: { storyboard: GeneratedStoryboard; model: string } };
type ApiErrorPayload = { error?: { message?: string } };

export async function generateStoryboard(
  projectId: string,
  input: GenerateStoryboardInput,
): Promise<{ storyboard: GeneratedStoryboard; model: string }> {
  let response: Response;
  try {
    response = await fetch(
      API_BASE_URL + "/projects/" + encodeURIComponent(projectId) + "/generate-storyboard",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        credentials: "include",
        cache: "no-store",
      },
    );
  } catch {
    throw new Error("Cannot connect to the Motion Studio API. Check that the API server is running.");
  }

  notifyWorkspaceAuthExpired(response);
  const payload = (await response.json().catch(() => ({}))) as StoryboardResponse & ApiErrorPayload;
  if (!response.ok) throw new Error(payload.error?.message ?? "Unable to generate the storyboard.");
  return payload.data;
}
