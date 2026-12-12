import {
  generatedStoryboardSchema,
  type GenerateStoryboardInput,
  type GeneratedStoryboard,
  type GeneratedStoryboardScene,
  type ProjectAspectRatio,
} from "@anithium/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";

const GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const GEMINI_API_REVISION = "2026-05-20";

const storyboardResponseSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    hook: { type: "string" },
    script: { type: "string" },
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          headline: { type: "string" },
          body: { type: "string" },
          kicker: { type: "string" },
          narration: { type: "string" },
          visualType: { type: "string", enum: ["KINETIC_TYPOGRAPHY", "ANIMATED_INTERFACE", "DIAGRAM", "OBJECT_ANIMATION"] },
          visualBrief: { type: "string" },
          durationSeconds: { type: "integer" },
        },
        required: ["title", "headline", "body", "kicker", "narration", "visualType", "visualBrief", "durationSeconds"],
      },
    },
  },
  required: ["title", "summary", "hook", "script", "scenes"],
};

type JsonRecord = Record<string, unknown>;
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function extractInteractionOutput(payload: unknown): string {
  if (!isRecord(payload)) return "";
  if (typeof payload.output_text === "string") return payload.output_text;
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  const textParts: string[] = [];
  for (const step of steps) {
    if (!isRecord(step) || step.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const item of step.content) {
      if (isRecord(item) && item.type === "text" && typeof item.text === "string") textParts.push(item.text);
    }
  }
  return textParts.join("").trim();
}

export function fitStoryboardDurations(scenes: GeneratedStoryboardScene[], targetDurationSeconds: number): GeneratedStoryboardScene[] {
  if (scenes.length === 0) return [];
  const rawTotal = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  const safeTotal = rawTotal > 0 ? rawTotal : scenes.length;
  const durations = scenes.map((scene) => Math.max(1, Math.round((scene.durationSeconds / safeTotal) * targetDurationSeconds)));
  let difference = targetDurationSeconds - durations.reduce((sum, duration) => sum + duration, 0);
  let cursor = 0;
  while (difference > 0) {
    const targetIndex = cursor % durations.length;
    durations[targetIndex] = (durations[targetIndex] ?? 0) + 1;
    difference -= 1;
    cursor += 1;
  }
  while (difference < 0) {
    const candidate = durations.map((duration, index) => ({ duration, index }))
      .filter((item) => item.duration > 1)
      .sort((left, right) => right.duration - left.duration)[0];
    if (!candidate) break;
    durations[candidate.index] = (durations[candidate.index] ?? 1) - 1;
    difference += 1;
  }
  return scenes.map((scene, index) => ({ ...scene, durationSeconds: durations[index] ?? scene.durationSeconds }));
}

export function buildStoryboardPrompt(input: GenerateStoryboardInput, aspectRatio: ProjectAspectRatio): string {
  return [
    "You are the senior creative director and short-form video scriptwriter for ANITHIUM, a technology and cybersecurity brand.",
    "Create a high-retention, production-ready storyboard for a short-form video. Follow the supplied JSON schema exactly.",
    "",
    "BRAND AND CREATIVE DIRECTION:",
    "- Visual identity: premium, minimal, dark obsidian and silver, with restrained cool-blue accents.",
    "- Design language: precise typography, strong contrast, editorial pacing, intentional negative space and sophisticated motion graphics.",
    "- Avoid generic AI visuals, stock-footage clichés, excessive emojis, random gradients and vague cinematic directions.",
    "- Prefer concrete directions implementable with kinetic typography, animated interface panels, diagrams or geometric object animation.",
    "- Use accurate, explainable claims. Never invent statistics, research, quotes, incidents or named sources. Qualify uncertain claims.",
    "- The first scene must create a curiosity gap. Each scene must advance one idea. End with a memorable takeaway and the supplied CTA.",
    "- Write concise spoken narration that sounds natural aloud. Do not merely repeat the headline.",
    "- Headlines must be short enough to read on a phone. Supporting text must remain concise.",
    "",
    "VIDEO BRIEF:",
    "Input mode: " + input.sourceType,
    "Topic: " + (input.topic || "Derive a concise topic from the supplied script."),
    ...(input.sourceType === "SCRIPT" ? [
      "AUTHORITATIVE USER SCRIPT (preserve its meaning, factual claims, names and numbers; do not add new claims):",
      input.sourceScript,
      "Divide this script into scene narration segments in the original order. Preserve its factual meaning, sequence, names and numbers; do not add unsupported claims.",
      ...(input.language === "HINGLISH" ? [
        "Convert the spoken scene narration to natural conversational Indian Hinglish, using Roman-script Hindi mixed with familiar English technology terms. Preserve meaning; do not keep an English-only narration merely because the source script is English.",
      ] : []),
    ] : []),
    "Objective: " + input.objective,
    "Audience: " + input.audience,
    "Platform: " + input.platform,
    "Target duration: " + input.targetDurationSeconds + " seconds",
    "Language: " + input.language,
    "Tone: " + input.tone,
    "Call to action: " + input.callToAction,
    "Canvas aspect ratio: " + aspectRatio,
    "",
    "STORYBOARD REQUIREMENTS:",
    "- Produce 3 to 12 scenes, each focused on one visual beat.",
    "- Scene durations should approximately add up to the target runtime; the app will normalize them exactly.",
    "- Include title, headline, body, kicker, narration, visualType, visualBrief and durationSeconds for every scene.",
    "- Use only KINETIC_TYPOGRAPHY, ANIMATED_INTERFACE, DIAGRAM or OBJECT_ANIMATION as visualType.",
    "- The script field is the complete spoken script in scene order, not a summary.",
    "- The hook must be a strong opening line suitable for the first 2-3 seconds.",
    "- For HINGLISH, use natural Hindi-English code switching, not literal translations. Prefer Roman-script Hindi mixed with familiar English technology terms for spoken narration.",
    "- When a user script is supplied, preserve its information and sequence. Divide it into scenes, but do not add unsupported facts.",
    "- Return JSON only, with no markdown fences or commentary.",
  ].join("\n");
}

function getProviderMessage(payload: unknown): string | undefined {
  if (!isRecord(payload) || !isRecord(payload.error)) return undefined;
  return typeof payload.error.message === "string" ? payload.error.message.slice(0, 500) : undefined;
}

export async function generateProjectStoryboard(input: GenerateStoryboardInput, aspectRatio: ProjectAspectRatio): Promise<{ storyboard: GeneratedStoryboard; model: string }> {
  if (!env.GEMINI_API_KEY) {
    throw new AppError(503, "AI_PROVIDER_NOT_CONFIGURED", "AI storyboard generation is not configured. Add GEMINI_API_KEY to the API environment and restart the API.");
  }

  let response: Response;
  try {
    response = await fetch(GEMINI_INTERACTIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY,
        "Api-Revision": GEMINI_API_REVISION,
      },
      body: JSON.stringify({
        model: env.GEMINI_MODEL,
        input: buildStoryboardPrompt(input, aspectRatio),
        store: false,
        response_format: { type: "text", mime_type: "application/json", schema: storyboardResponseSchema },
      }),
      signal: AbortSignal.timeout(env.GEMINI_API_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new AppError(504, "AI_PROVIDER_TIMEOUT", "Storyboard generation timed out. Try again with a shorter brief.");
    }
    throw new AppError(502, "AI_PROVIDER_UNAVAILABLE", "Could not connect to the AI provider. Check the API server network and try again.");
  }

  const providerPayload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const providerMessage = getProviderMessage(providerPayload);
    if (response.status === 429) throw new AppError(429, "AI_PROVIDER_RATE_LIMITED", "The AI provider rate limit was reached. Wait briefly and try again.");
    if (response.status === 401 || response.status === 403) {
      throw new AppError(503, "AI_PROVIDER_AUTH_FAILED", "The configured Gemini API key could not authorize generation. Check the key and model access.");
    }
    console.error("Gemini storyboard request failed:", response.status, providerMessage ?? "No provider message.");
    throw new AppError(502, "AI_PROVIDER_ERROR", "The AI provider could not generate this storyboard. Try again or adjust the brief.");
  }

  const outputText = extractInteractionOutput(providerPayload);
  if (!outputText) throw new AppError(502, "AI_PROVIDER_EMPTY_RESPONSE", "The AI provider returned an empty storyboard. Please try again.");

  let untrustedOutput: unknown;
  try {
    untrustedOutput = JSON.parse(outputText);
  } catch {
    throw new AppError(502, "AI_OUTPUT_INVALID_JSON", "The AI provider returned an invalid storyboard. Please generate it again.");
  }

  const parsed = generatedStoryboardSchema.safeParse(untrustedOutput);
  if (!parsed.success) {
    console.error("Gemini storyboard failed output validation:", parsed.error.issues.slice(0, 5));
    throw new AppError(502, "AI_OUTPUT_INVALID_SCHEMA", "The generated storyboard did not pass validation. Please try again.");
  }

  return {
    storyboard: { ...parsed.data, scenes: fitStoryboardDurations(parsed.data.scenes, input.targetDurationSeconds) },
    model: env.GEMINI_MODEL,
  };
}
