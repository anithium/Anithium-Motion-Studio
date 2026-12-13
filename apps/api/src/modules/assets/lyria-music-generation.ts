import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import { googleCloudAuthenticator } from "../../infrastructure/google-cloud-auth.js";

type JsonRecord = Record<string, unknown>;

export type GeneratedMusicTrack = {
  buffer: Buffer;
  mimeType: "audio/mpeg";
  model: string;
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findAudioBlock(payload: unknown): { data: string; mimeType: string } | null {
  if (!isRecord(payload)) return null;

  const outputAudio = payload.output_audio;
  if (isRecord(outputAudio) && typeof outputAudio.data === "string") {
    return {
      data: outputAudio.data,
      mimeType: typeof outputAudio.mime_type === "string" ? outputAudio.mime_type : "audio/mpeg",
    };
  }

  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  for (const step of steps) {
    if (!isRecord(step) || step.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const item of step.content) {
      if (isRecord(item) && item.type === "audio" && typeof item.data === "string") {
        return {
          data: item.data,
          mimeType: typeof item.mime_type === "string" ? item.mime_type : "audio/mpeg",
        };
      }
    }
  }

  return null;
}

export function decodeLyriaMusicOutput(payload: unknown): GeneratedMusicTrack | null {
  const audio = findAudioBlock(payload);
  if (!audio || !["audio/mpeg", "audio/mp3"].includes(audio.mimeType)) return null;

  const base64 = audio.data.replace(/^data:audio\/(?:mpeg|mp3);base64,/i, "");
  if (!base64 || base64.length > 64 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    return null;
  }

  const buffer = Buffer.from(base64, "base64");
  if (buffer.length < 4096 || buffer.length > 48 * 1024 * 1024) return null;
  return { buffer, mimeType: "audio/mpeg", model: env.LYRIA_MUSIC_MODEL };
}

export function buildLyriaMusicPrompt(
  projectTitle: string,
  narration: string[],
  targetDurationSeconds: number,
  motionIntensity: "CALM" | "DYNAMIC" | "HIGH_ENERGY" = "DYNAMIC",
): string {
  const scriptContext = narration.join(" ").replace(/\s+/g, " ").slice(0, 2200);
  const energyDirection = motionIntensity === "HIGH_ENERGY"
    ? "Confident, propulsive energy with crisp electronic percussion, controlled impacts and evolving rhythmic momentum."
    : motionIntensity === "CALM"
      ? "Restrained, minimal energy with spacious pads, delicate pulses and subtle movement."
      : "Balanced cinematic energy with a steady pulse, warm synth layers and purposeful transitions.";

  return [
    "Compose an original, premium-quality instrumental soundtrack for an ANITHIUM technology and cybersecurity short-form reel.",
    "Project topic: " + projectTitle,
    "Narration context (use for mood and musical storytelling, do not speak or sing these words): " + scriptContext,
    "Target reel duration: approximately " + Math.max(8, Math.min(180, Math.round(targetDurationSeconds))) + " seconds.",
    "Musical direction: modern cinematic electronic editorial score, sophisticated analog synth textures, restrained sub bass, warm atmospheric pads, precise low-key percussion, subtle digital rhythm and clean spacious production.",
    "Brand mood: intelligent, confident, secure, forward-looking, premium and technically precise. Avoid horror, aggressive EDM, childish sounds, generic corporate ukulele, excessive trailer booms and harsh high frequencies.",
    energyDirection,
    "Arrange a clear musical arc: an intriguing opening pulse, a gradual rhythmic build, a confident middle section, small transition lifts between ideas and a resolved ending that can fade cleanly under narration.",
    "Instrumental only. No vocals, no lyrics, no speech, no sampled dialogue, no sound effects, no recognizable melodies and no imitation of any existing artist or copyrighted soundtrack.",
    "Leave midrange space for a spoken voiceover. Keep the percussion and bass controlled so narration remains clear on phone speakers.",
    "Create a coherent musical composition with a real groove and evolving arrangement, not a collection of beeps or isolated sound effects.",
  ].join("\n");
}

function providerErrorMessage(payload: unknown): string | undefined {
  if (!isRecord(payload) || !isRecord(payload.error)) return undefined;
  return typeof payload.error.message === "string" ? payload.error.message.slice(0, 500) : undefined;
}

export async function generateProjectMusic(
  projectTitle: string,
  narration: string[],
  targetDurationSeconds: number,
  motionIntensity: "CALM" | "DYNAMIC" | "HIGH_ENERGY" = "DYNAMIC",
): Promise<GeneratedMusicTrack> {
  const [projectId, accessToken] = await Promise.all([
    googleCloudAuthenticator.getProjectId(),
    googleCloudAuthenticator.getAccessToken(),
  ]);
  const requestUrl = "https://aiplatform.googleapis.com/v1/projects/" +
    encodeURIComponent(projectId) + "/locations/global/interactions";

  let response: Response;
  try {
    response = await fetch(requestUrl, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.LYRIA_MUSIC_MODEL,
        background: false,
        store: false,
        input: [{
          type: "user_input",
          content: [{
            type: "text",
            text: buildLyriaMusicPrompt(projectTitle, narration, targetDurationSeconds, motionIntensity),
          }],
        }],
      }),
      signal: AbortSignal.timeout(env.LYRIA_MUSIC_TIMEOUT_MS),
    });
  } catch {
    throw new AppError(502, "LYRIA_PROVIDER_UNAVAILABLE", "Google Lyria music generation could not be reached.");
  }

  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = providerErrorMessage(payload);
    console.warn("Google Lyria music generation failed:", response.status, detail ?? "No provider message.");
    if (response.status === 429) {
      throw new AppError(429, "LYRIA_RATE_LIMITED", "The Lyria music-generation quota was reached.");
    }
    throw new AppError(
      502,
      "LYRIA_GENERATION_FAILED",
      "Google Lyria could not generate the soundtrack. Check Vertex AI permissions, billing and model access.",
    );
  }

  const generated = decodeLyriaMusicOutput(payload);
  if (!generated) {
    throw new AppError(502, "LYRIA_OUTPUT_INVALID", "Lyria did not return a valid inline MP3 soundtrack.");
  }

  return generated;
}
