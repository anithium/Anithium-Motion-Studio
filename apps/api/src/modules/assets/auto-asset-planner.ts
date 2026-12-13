import { z } from "zod";
import type { ProjectAspectRatio } from "@anithium/shared";
import { env } from "../../config/env.js";
import { extractInteractionOutput } from "../storyboard/storyboard.service.js";
import { getAiProvider } from "../ai/provider-registry.js";

export type AutoAssetSceneContext = {
  id: string;
  title: string;
  headline: string | null;
  body: string | null;
  narration: string;
  visualType: string;
  visualBrief: string | null;
  durationSeconds: number;
};

export type AutoAssetScenePlan = {
  sceneId: string;
  assetMode: "IMAGE" | "NONE";
  searchQuery: string;
  rationale: string;
};

const generatedPlanSchema = z.object({
  plans: z.array(z.object({
    sceneId: z.string().min(1).max(64),
    assetMode: z.enum(["IMAGE", "NONE"]),
    searchQuery: z.string().trim().max(100),
    rationale: z.string().trim().max(240),
  })).max(12),
});

const generatedPlanResponseSchema = {
  type: "object",
  properties: {
    plans: {
      type: "array",
      items: {
        type: "object",
        properties: {
          sceneId: { type: "string" },
          assetMode: { type: "string", enum: ["IMAGE", "NONE"] },
          searchQuery: { type: "string" },
          rationale: { type: "string" },
        },
        required: ["sceneId", "assetMode", "searchQuery", "rationale"],
      },
    },
  },
  required: ["plans"],
};

const STOP_WORDS = new Set([
  "about", "after", "also", "are", "can", "could", "from", "have", "into", "just",
  "more", "only", "that", "the", "their", "there", "these", "this", "those", "through",
  "what", "when", "where", "which", "with", "your", "and", "for", "but", "not",
  "you", "they", "them", "then", "than", "will", "would", "should", "must",
]);

export function buildFallbackAssetSearchQuery(scene: AutoAssetSceneContext): string {
  const source = [scene.headline, scene.title, scene.body, scene.visualBrief, scene.narration]
    .filter(Boolean)
    .join(" ")
    .replace(/ASSET_PRESET:\s*[a-z-]+/ig, " ")
    .replace(/SCENE_TRANSITION:\s*[A-Z_]+/ig, " ")
    .replace(/TITLE_MOTION:\s*[A-Z_]+/ig, " ")
    .replace(/PRESENTER_MODE:\s*[A-Z_]+/ig, " ")
    .replace(/MASK_REVEAL:\s*[A-Z_]+/ig, " ")
    .replace(/PARTICLE_MODE:\s*[A-Z_]+/ig, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .toLowerCase();

  const words = source.split(/\s+/).filter((word) =>
    word.length > 2 && !STOP_WORDS.has(word) && !/^\d+$/.test(word),
  );
  return [...new Set(words)].slice(0, 8).join(" ").slice(0, 100) || "abstract technology background";
}

function createFallbackPlans(scenes: AutoAssetSceneContext[]): AutoAssetScenePlan[] {
  return scenes.map((scene) => ({
    sceneId: scene.id,
    assetMode: "IMAGE",
    searchQuery: buildFallbackAssetSearchQuery(scene),
    rationale: "A relevant supporting visual can reinforce the scene without replacing its motion graphics.",
  }));
}

export function buildAutoAssetPlannerPrompt(
  scenes: AutoAssetSceneContext[],
  aspectRatio: ProjectAspectRatio,
): string {
  return [
    "You are the visual asset director for ANITHIUM Motion Studio.",
    "Plan optional supporting imagery for the supplied short-form video scenes.",
    "Return exactly one plan per scene, preserving each sceneId exactly.",
    "Select IMAGE only when a real photograph or illustration improves comprehension; otherwise select NONE because native kinetic typography, diagrams and vector motion graphics are stronger.",
    "Search queries must be concise English phrases describing a concrete subject, object, environment or visual metaphor; do not include generic words such as stock photo, image, background or wallpaper.",
    "Do not request logos, copyrighted characters, specific branded products, text rendered inside images, or unsupported factual imagery.",
    "Prefer clean compositions with a clear focal point, room for typography, and imagery that can be cropped to the target portrait canvas.",
    "A visual should support the narration, not repeat the headline or overwhelm the text.",
    "Do not add factual details that are absent from the supplied scene.",
    "Target aspect ratio: " + aspectRatio,
    "Brand palette: Midnight Navy #101B27, Slate Blue #182838, Soft White #F4F6F7, Calm Teal #75C6B5, Warm Amber #F0B86D, Soft Coral #F17D78.",
    "SCENES:",
    JSON.stringify(scenes.map((scene) => ({
      sceneId: scene.id,
      title: scene.title,
      headline: scene.headline ?? "",
      body: scene.body ?? "",
      narration: scene.narration,
      visualType: scene.visualType,
      visualBrief: scene.visualBrief ?? "",
      durationSeconds: scene.durationSeconds,
    }))),
    "Return JSON only using the required schema.",
  ].join("\n");
}

export async function planSceneVisualAssets(
  scenes: AutoAssetSceneContext[],
  aspectRatio: ProjectAspectRatio,
): Promise<AutoAssetScenePlan[]> {
  const fallback = createFallbackPlans(scenes);
  if (scenes.length === 0) return [];
  const provider = getAiProvider();
  if (!provider.isConfigured()) return fallback;

  try {
    const response = await provider.generate({
      task: "structured-text",
      model: env.GEMINI_MODEL,
      prompt: buildAutoAssetPlannerPrompt(scenes, aspectRatio),
      schema: generatedPlanResponseSchema,
    }, env.GEMINI_API_TIMEOUT_MS);

    if (!response.ok) {
      console.warn("AI visual asset planning returned HTTP " + response.status + "; using scene-derived search terms.");
      return fallback;
    }

    const payload: unknown = await response.json().catch(() => ({}));
    const outputText = extractInteractionOutput(payload);
    if (!outputText) return fallback;

    const parsedJson: unknown = JSON.parse(outputText);
    const parsed = generatedPlanSchema.safeParse(parsedJson);
    if (!parsed.success) {
      console.warn("AI visual asset plan did not pass validation; using scene-derived search terms.");
      return fallback;
    }

    const sceneIds = new Set(scenes.map((scene) => scene.id));
    const received = new Map(parsed.data.plans
      .filter((plan) => sceneIds.has(plan.sceneId))
      .map((plan) => [plan.sceneId, plan]));

    return scenes.map((scene) => {
      const plan = received.get(scene.id);
      if (!plan) return fallback.find((item) => item.sceneId === scene.id)!;
      return {
        ...plan,
        searchQuery: plan.searchQuery || buildFallbackAssetSearchQuery(scene),
      };
    });
  } catch (error) {
    console.warn("AI visual asset planning failed; using scene-derived search terms:", error);
    return fallback;
  }
}
