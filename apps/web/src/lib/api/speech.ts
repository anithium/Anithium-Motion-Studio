import type { ProjectAsset } from "./assets";
import { notifyWorkspaceAuthExpired } from "./authorization";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

export const ttsVoiceOptions = [
  { value: "Iapetus", label: "Iapetus · Clear" },
  { value: "Charon", label: "Charon · Informative" },
  { value: "Orus", label: "Orus · Firm" },
  { value: "Alnilam", label: "Alnilam · Firm" },
  { value: "Sadaltager", label: "Sadaltager · Knowledgeable" },
  { value: "Zubenelgenubi", label: "Zubenelgenubi · Casual" },
] as const;

export type TtsVoice = (typeof ttsVoiceOptions)[number]["value"];

export const ttsStyleOptions = [
  { value: "", label: "Natural · recommended" },
  { value: "natural conversational Hinglish, relaxed pace", label: "Natural Hinglish" },
  { value: "warm, friendly and conversational", label: "Warm and conversational" },
  { value: "confident, measured and professional", label: "Confident and professional" },
  { value: "calm, thoughtful and unhurried", label: "Calm and thoughtful" },
  { value: "energetic, upbeat and expressive without rushing", label: "Energetic and expressive" },
  { value: "expressive storytelling with natural pauses", label: "Storytelling" },
] as const;

export type SceneVoiceoverResult = {
  asset: ProjectAsset;
  voice: string;
  model: string;
};

type ApiErrorPayload = {
  error?: { message?: string };
  data?: SceneVoiceoverResult;
};

export async function generateSceneVoiceover(
  projectId: string,
  sceneId: string,
  input: { narration: string; voice: TtsVoice; style: string },
): Promise<SceneVoiceoverResult> {
  let response: Response;
  try {
    response = await fetch(
      API_BASE_URL + "/projects/" + encodeURIComponent(projectId) +
        "/scenes/" + encodeURIComponent(sceneId) + "/generate-voice",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        credentials: "include",
        cache: "no-store",
      },
    );
  } catch {
    throw new Error("Cannot connect to the Motion Studio API.");
  }

  notifyWorkspaceAuthExpired(response);
  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload;
  if (!response.ok) {
    throw new Error(payload.error?.message ?? "Unable to generate this voiceover.");
  }
  if (!payload.data?.asset) {
    throw new Error("The API did not return a generated audio asset.");
  }
  return payload.data;
}


export async function generateProjectVoiceover(
  projectId: string,
  input: { voice: TtsVoice; style: string },
): Promise<SceneVoiceoverResult> {
  let response: Response;
  try {
    response = await fetch(
      API_BASE_URL + "/projects/" + encodeURIComponent(projectId) + "/generate-voiceover",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        credentials: "include",
        cache: "no-store",
      },
    );
  } catch {
    throw new Error("Cannot connect to the Motion Studio API.");
  }

  notifyWorkspaceAuthExpired(response);
  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload;
  if (!response.ok) throw new Error(payload.error?.message ?? "Unable to generate the project voiceover.");
  if (!payload.data?.asset) throw new Error("The API did not return a project voiceover asset.");
  return payload.data;
}
