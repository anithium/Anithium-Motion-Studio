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
    "- Do not force the old Midnight Navy/Teal look. The editor applies one of eleven selectable project art directions (including a light Live Heatmap system with H3 hex cells, driver pings and real-time data-flow graphics, alongside paper collage, cyber HUD, data lab, terminal, cinema, brutalist, orbital, editorial and minimal mono). Describe the scene graphics and composition, but do not override the project template palette with a fixed brand colour set.",
    "- Keep most frames calm and uncluttered. Use a small number of deliberate layers: one dominant message, one supporting visual, and restrained decorative detail. Colour should reinforce meaning, not decorate every object.",
    "- Use a deliberate mix of animated vector shapes, masked reveals, line-draw animations, counters, progress bars, chart-like data visualisations, network nodes, interface fragments, iconography and dimensional geometric forms. Use clear easing and purposeful transitions rather than constant movement.",
    "- Avoid generic AI visuals, stock-footage clichés, excessive emojis, muddy gradients, template-like card grids and vague cinematic directions.",
    "- The selected motion style is " + input.motionStyle + ". KINETIC_EDITORIAL means typography-led editorial compositions; TECH_EXPLAINER means systems, interface fragments and connected diagrams; DATA_STORY means readable counters, charts and comparisons; ABSTRACT_TECH means restrained geometric forms and particles.",
    "- The selected motion intensity is " + input.motionIntensity + ". CALM uses fewer elements and slower easing; DYNAMIC uses balanced staggered movement; HIGH_ENERGY uses faster cuts and sharper transitions but never sacrifices legibility.",
    "- Presenter mode is " + input.presenterMode + ". NONE means typography and graphics only; ANIME_HOST means one small 2D illustrated host in a reserved side zone, never behind or across text. Keep the host optional and subordinate to the visual message.",
    "- For spoken narration, use short synchronised kinetic word/phrase reveals. The renderer adds a large animated lower-third caption treatment; keep the headline separate and do not write subtitle-card instructions into visualBrief.",
    "- Reels safe composition: keep the main headline and graphic focal point in the upper 60% of the canvas. Reserve a clear lower-third zone for large animated narration captions and avoid platform controls at the very bottom.",
    "- Use accurate, explainable claims. Never invent statistics, research, quotes, incidents or named sources. Qualify uncertain claims.",
    "- The first scene must create a curiosity gap. Each scene must advance one idea. End with a memorable takeaway and the supplied CTA.",
    "- Write concise spoken narration that sounds natural aloud. Do not merely repeat the headline.",
    "- Every scene must have one unmistakable primary point in the headline field; never bury the main point in supporting body text.",
    "- Keep headlines short (ideally 2–7 words), concrete and phone-readable. The headline is always the most important on-screen text.",
    "- The body is optional and strictly secondary: one short explanation, never a second heading or a peer item.",
    "- For numbered steps or parallel list items, use the same visualType, headline structure, casing and wording pattern in every sibling scene. Put the step number and key phrase in each headline (for example, 01 — LEAST PRIVILEGE; 02 — HUMAN APPROVAL).",
    "- Use kicker for a small consistent label such as STEP 01 / 03. Do not use body text to carry a heading.",
    "- Use a deliberate mix of KINETIC_TYPOGRAPHY, ANIMATED_INTERFACE, DIAGRAM and OBJECT_ANIMATION. Do not use the same visualType for more than two consecutive scenes unless the story is a parallel list that needs a consistent layout.",
    "- Keep each scene to one headline and at most one concise supporting line; never alternate primary points between large headline and small body text.",
    "- visualBrief must describe the actual animation recipe: the main graphic, entry motion, hold state, exit/transition, timing and accent-colour usage. Describe geometry and text as separate layers.",
    "- Avoid overlap by assigning every scene a clear layout: headline zone, graphic zone and caption zone. Never place the headline over a dense diagram, graph labels or the Anithium logo.",
    "- Keep the selected project template palette and typography consistent across a reel, but vary scene composition, vector preset, icon/diagram treatment, camera framing and motion between scenes.",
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
    "Motion graphics style: " + input.motionStyle,
    "Motion intensity: " + input.motionIntensity,
    "Presenter mode: " + input.presenterMode,
    "Call to action: " + input.callToAction,
    "Canvas aspect ratio: " + aspectRatio,
    "",
    "STORYBOARD REQUIREMENTS:",
    "- Produce 3 to 12 scenes, each focused on one visual beat.",
    "- Scene durations should approximately add up to the target runtime; the app will normalize them exactly.",
    "- Include title, headline, body, kicker, narration, visualType, visualBrief and durationSeconds for every scene.",
    "- Use only KINETIC_TYPOGRAPHY, ANIMATED_INTERFACE, DIAGRAM or OBJECT_ANIMATION as visualType.",
    "- For data or comparison scenes, only show numerical labels explicitly supplied by the user or present in the source script. Decorative chart geometry must not imply fabricated statistics.",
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
