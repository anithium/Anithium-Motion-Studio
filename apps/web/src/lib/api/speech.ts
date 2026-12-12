import type { ProjectAsset } from "./assets";
import { notifyWorkspaceAuthExpired } from "./authorization";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

export const ttsVoiceOptions = [
  { value: "Iapetus", label: "Iapetus · clear male" },
  { value: "Charon", label: "Charon · informative male" },
  { value: "Orus", label: "Orus · firm male" },
  { value: "Alnilam", label: "Alnilam · firm male" },
  { value: "Sadaltager", label: "Sadaltager · knowledgeable male" },
  { value: "Zubenelgenubi", label: "Zubenelgenubi · casual male" },
] as const;

export type TtsVoice = (typeof ttsVoiceOptions)[number]["value"];

export const ttsStyleOptions = [
  { value: "natural conversational delivery, clear diction, steady medium pace", label: "Natural and clear" },
  { value: "confident, precise and professional", label: "Confident and professional" },
  { value: "warm, friendly and conversational", label: "Warm and conversational" },
  { value: "calm, measured and thoughtful", label: "Calm and thoughtful" },
  { value: "energetic, upbeat and expressive", label: "Energetic and upbeat" },
  { value: "dramatic, cinematic and deliberate", label: "Dramatic and cinematic" },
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
