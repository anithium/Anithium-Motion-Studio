import {
  generatedStoryboardSchema,
  type GenerateStoryboardInput,
  type GeneratedStoryboard,
  type GeneratedStoryboardScene,
  type ProjectAspectRatio,
} from "@anithium/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import { getAiProvider } from "../ai/provider-registry.js";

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
    "- Visual identity: deep ink navy (#07111B), crisp white (#F5F8FB), electric cyan (#3DE0EE) and signal coral (#FF735C). Cyan communicates information; coral marks risk, urgency or key warnings.",
    "- Design language: high-contrast editorial motion, oversized kinetic type, deliberate negative space, sharp geometric accents and confident pacing. Avoid pale grey as the main accent.",
    "- Avoid generic AI visuals, stock-footage clichés, excessive emojis, muddy gradients and vague cinematic directions.",
    "- Prefer concrete directions implementable with kinetic typography, animated interface panels, diagrams or geometric object animation. The renderer adds an original 2D anime-inspired male presenter on the right during kinetic-typography scenes.",
    "- For spoken narration, design for word-by-word kinetic reveals and active-word emphasis, not static subtitle bars or sentence-long caption cards.",
    "- Instagram Reels composition: keep important text and the presenter within the central safe area. Leave the top 14%, bottom 35% and both outer 6% margins free of critical content; keep the lower third visually quiet for the account name, caption and action controls.",
    "- Use accurate, explainable claims. Never invent statistics, research, quotes, incidents or named sources. Qualify uncertain claims.",
    "- The first scene must create a curiosity gap. Each scene must advance one idea. End with a memorable takeaway and the supplied CTA.",
    "- Write concise spoken narration that sounds natural aloud. Do not merely repeat the headline.",
    "- Every scene must have one unmistakable primary point in the headline field; never bury the main point in supporting body text.",
    "- Keep headlines short (ideally 2–7 words), concrete and phone-readable. The headline is always the most important on-screen text.",
    "- The body is optional and strictly secondary: one short explanation, never a second heading or a peer item.",
    "- For numbered steps or parallel list items, use the same visualType, headline structure, casing and wording pattern in every sibling scene. Put the step number and key phrase in each headline (for example, 01 — LEAST PRIVILEGE; 02 — HUMAN APPROVAL).",
    "- Use kicker for a small consistent label such as STEP 01 / 03. Do not use body text to carry a heading.",
    "- Prefer KINETIC_TYPOGRAPHY for short list/point scenes so every peer point receives the same large headline treatment.",
    "- Keep each scene to one headline and at most one concise supporting line; never alternate primary points between large headline and small body text.",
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
  const provider = getAiProvider();
  if (!provider.isConfigured()) {
    throw new AppError(503, "AI_PROVIDER_NOT_CONFIGURED", "AI storyboard generation is not configured. Add the configured provider key to the API environment and restart the API.");
  }

  const response = await provider.generate({
    task: "structured-text",
    model: env.GEMINI_MODEL,
    prompt: buildStoryboardPrompt(input, aspectRatio),
    schema: storyboardResponseSchema,
  }, env.GEMINI_API_TIMEOUT_MS);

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
