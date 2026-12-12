import type { ProjectAsset } from "./assets";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

export const ttsVoiceOptions = [
  { value: "Kore", label: "Kore · firm" },
  { value: "Aoede", label: "Aoede · breezy" },
  { value: "Charon", label: "Charon · informative" },
  { value: "Puck", label: "Puck · upbeat" },
  { value: "Zephyr", label: "Zephyr · bright" },
  { value: "Fenrir", label: "Fenrir · excitable" },
  { value: "Leda", label: "Leda · youthful" },
  { value: "Orus", label: "Orus · firm" },
] as const;

export type TtsVoice = (typeof ttsVoiceOptions)[number]["value"];

export const ttsStyleOptions = [
  { value: "clear, natural narration", label: "Clear and natural" },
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
        cache: "no-store",
      },
    );
  } catch {
    throw new Error("Cannot connect to the Motion Studio API.");
  }

  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload;
  if (!response.ok) {
    throw new Error(payload.error?.message ?? "Unable to generate this voiceover.");
  }
  if (!payload.data?.asset) {
    throw new Error("The API did not return a generated audio asset.");
  }
  return payload.data;
}
