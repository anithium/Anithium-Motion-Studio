import { projectVoiceoverAlignmentSchema, type RenderManifest } from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import { env } from "../../config/env.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import { createProjectVoiceoverAsset, createSceneAudioAsset, inspectPcmWav } from "../assets/asset-storage.service.js";
import { getAiProvider } from "../ai/provider-registry.js";
import { alignProjectVoiceoverLocally } from "../render-jobs/voiceover-alignment.service.js";

export const ttsVoiceNames = [
  "Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede",
  "Callirrhoe", "Autonoe", "Enceladus", "Iapetus", "Umbriel", "Algieba",
  "Despina", "Erinome", "Algenib", "Rasalgethi", "Laomedeia", "Achernar",
  "Alnilam", "Schedar", "Gacrux", "Pulcherrima", "Achird", "Zubenelgenubi",
  "Vindemiatrix", "Sadachbia", "Sadaltager", "Sulafat",
] as const;

export type TtsVoiceName = (typeof ttsVoiceNames)[number];

export type GenerateSceneVoiceInput = {
  narration: string;
  voice: TtsVoiceName;
  style: string;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildTtsInteractionRequest(
  input: GenerateSceneVoiceInput,
  model = env.GEMINI_TTS_MODEL,
): JsonRecord {
  const transcriptPart: Record<string, unknown> = {
    type: "text",
    text: input.narration,
  };
  if (input.style.trim()) {
    transcriptPart.annotations = [{
      type: "speech_metadata",
      style: input.style.trim(),
    }];
  }
  return {
    model,
    input: [{
      type: "user_input",
      content: [transcriptPart],
    }],
    response_format: { type: "audio" },
    generation_config: { speech_config: [{ voice: input.voice }] },
  };
}

export function extractGeneratedWav(payload: unknown): Buffer {
  if (!isRecord(payload)) {
    throw new AppError(502, "GEMINI_TTS_RESPONSE_INVALID", "Gemini returned an invalid voiceover response.");
  }

  let encodedAudio: string | undefined;
  if (isRecord(payload.output_audio) && typeof payload.output_audio.data === "string") {
    encodedAudio = payload.output_audio.data;
  }

  if (!encodedAudio && Array.isArray(payload.steps)) {
    for (const step of [...payload.steps].reverse()) {
      if (!isRecord(step) || step.type !== "model_output" || !Array.isArray(step.content)) continue;
      const audioPart = step.content.find((part) => isRecord(part) && part.type === "audio" && typeof part.data === "string");
      if (isRecord(audioPart) && typeof audioPart.data === "string") {
        encodedAudio = audioPart.data;
        break;
      }
    }
  }

  if (!encodedAudio || !/^[A-Za-z0-9+/]+={0,2}$/.test(encodedAudio)) {
    throw new AppError(502, "GEMINI_TTS_AUDIO_MISSING", "Gemini did not return an audio track. Please retry the voiceover.");
  }

  const audioBuffer = Buffer.from(encodedAudio, "base64");
  if (
    audioBuffer.length < 12 ||
    audioBuffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
    audioBuffer.subarray(8, 12).toString("ascii") !== "WAVE"
  ) {
    throw new AppError(502, "GEMINI_TTS_AUDIO_INVALID", "Gemini returned audio in an unsupported format. A WAV file was expected.");
  }

  inspectPcmWav(audioBuffer);
  return audioBuffer;
}

function providerFailureMessage(status: number): { code: string; message: string; statusCode: number } {
  if (status === 401 || status === 403) {
    return {
      code: "GEMINI_TTS_ACCESS_DENIED",
      message: "Gemini denied access to the voice model. Check your API key, account verification and model availability.",
      statusCode: 502,
    };
  }
  if (status === 429) {
    return {
      code: "GEMINI_TTS_RATE_LIMITED",
      message: "Gemini voice generation is temporarily rate-limited. Check your quota or retry later.",
      statusCode: 429,
    };
  }
  return {
    code: "GEMINI_TTS_FAILED",
    message: "Gemini could not generate this voiceover. Please retry.",
    statusCode: 502,
  };
}

async function requestGeminiVoiceoverAudio(
  narration: string,
  input: GenerateSceneVoiceInput,
): Promise<Buffer> {
  const provider = getAiProvider();
  if (!provider.isConfigured()) {
    throw new AppError(503, "AI_PROVIDER_NOT_CONFIGURED", "Add the configured AI provider key to the API environment to enable voice generation.");
  }
  if (!narration.trim()) throw new AppError(422, "NARRATION_REQUIRED", "Add narration before generating a voiceover.");
  if (narration.length > 6000) throw new AppError(422, "NARRATION_TOO_LONG", "The complete narration must be 6,000 characters or fewer.");

  const response = await provider.generate({
    task: "speech",
    model: env.GEMINI_TTS_MODEL,
    text: narration,
    voice: input.voice,
    style: input.style,
  }, env.GEMINI_TTS_TIMEOUT_MS);

  if (!response.ok) {
    const failure = providerFailureMessage(response.status);
    throw new AppError(failure.statusCode, failure.code, failure.message, { providerStatus: response.status });
  }

  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    throw new AppError(502, "GEMINI_TTS_RESPONSE_INVALID", "The AI provider returned an unreadable voiceover response.");
  }
  return extractGeneratedWav(responseBody);
}

export async function generateSceneVoiceover(
  projectId: string,
  sceneId: string,
  input: GenerateSceneVoiceInput,
) {
  const narration = input.narration.trim();
  const scene = await prisma.scene.findFirst({
    where: { id: sceneId, projectId, project: { archivedAt: null } },
    select: { id: true },
  });
  if (!scene) throw new AppError(404, "SCENE_NOT_FOUND", "The requested scene was not found in this project.");

  const audioBuffer = await requestGeminiVoiceoverAudio(narration, input);
  const asset = await createSceneAudioAsset(projectId, sceneId, narration, audioBuffer, {
    model: env.GEMINI_TTS_MODEL, voice: input.voice, style: input.style,
  });
  return { asset, voice: input.voice, model: env.GEMINI_TTS_MODEL };
}

export function buildProjectVoiceoverNarration(sceneNarrations: readonly string[]): string {
  const blocks = sceneNarrations.map((value) => value.trim()).filter(Boolean);
  const plainNarration = blocks.join("\n\n");
  if (blocks.length < 2) return plainNarration;

  // Blank paragraphs create a natural scene boundary without adding words the
  // aligner could mistake for spoken narration.
  return plainNarration;
}

export async function generateProjectVoiceover(
  projectId: string,
  input: Omit<GenerateSceneVoiceInput, "narration">,
) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: {
      id: true,
      width: true,
      height: true,
      fps: true,
      visualTemplate: true,
      scenes: {
        orderBy: { position: "asc" },
        select: { id: true, title: true, headline: true, narration: true, durationSeconds: true },
      },
    },
  });
  if (!project) throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");

  // Keep the saved narration in order; paragraph breaks are non-spoken scene boundaries.
  const narration = buildProjectVoiceoverNarration(project.scenes.map((scene) => scene.narration));
  if (!narration) {
    throw new AppError(422, "NARRATION_REQUIRED", "Add narration to at least one saved scene before generating the project voiceover.");
  }

  const audioBuffer = await requestGeminiVoiceoverAudio(narration, {
    narration, voice: input.voice, style: input.style,
  });
  const voiceoverDuration = inspectPcmWav(audioBuffer).durationSeconds;
  const alignmentManifest: RenderManifest = {
    version: 1,
    width: project.width,
    height: project.height,
    fps: project.fps,
    visualTemplate: project.visualTemplate,
    voiceoverTrack: {
      storageKey: "audios/project-voiceover-alignment.wav",
      mimeType: "audio/wav",
      durationSeconds: voiceoverDuration,
    },
    scenes: project.scenes.map((scene) => ({
      id: scene.id,
      visualType: "KINETIC_TYPOGRAPHY",
      headline: scene.headline?.trim() || scene.title,
      narration: scene.narration,
      durationFrames: Math.max(1, Math.round(scene.durationSeconds * project.fps)),
    })),
  };
  const alignedManifest = await alignProjectVoiceoverLocally(alignmentManifest, audioBuffer, {
    command: env.WHISPER_CPP_PATH,
    modelPath: env.WHISPER_MODEL_PATH,
    threads: env.WHISPER_THREADS,
  });
  const hasWordTimingForEveryNarratedScene = alignedManifest.scenes.every((scene, index) =>
    !project.scenes[index]!.narration.trim() || (scene.captionSegments?.length ?? 0) > 0,
  );
  const parsedAlignment = hasWordTimingForEveryNarratedScene
    ? projectVoiceoverAlignmentSchema.safeParse({
        version: 1,
        fps: project.fps,
        scenes: alignedManifest.scenes.map((scene, index) => ({
          sceneId: project.scenes[index]!.id,
          durationFrames: scene.durationFrames,
          captionSegments: scene.captionSegments ?? [],
        })),
      })
    : null;
  const alignment = parsedAlignment?.success ? parsedAlignment.data : undefined;

  const asset = await createProjectVoiceoverAsset(projectId, audioBuffer, {
    model: env.GEMINI_TTS_MODEL,
    voice: input.voice,
    style: input.style,
    ...(alignment ? { alignment } : {}),
  });
  return { asset, voice: input.voice, model: env.GEMINI_TTS_MODEL };
}
