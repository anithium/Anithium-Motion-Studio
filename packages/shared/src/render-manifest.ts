import { z } from "zod";

export const renderSceneSchema = z.object({
  id: z.string().min(1).max(80),
  kicker: z.string().max(100).optional(),
  headline: z.string().min(1).max(160),
  body: z.string().max(240).optional(),
  durationFrames: z.number().int().positive().max(3600),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const renderManifestSchema = z.object({
  version: z.literal(1),
  width: z.number().int().min(360).max(3840),
  height: z.number().int().min(360).max(3840),
  fps: z.number().int().min(12).max(60),
  scenes: z.array(renderSceneSchema).min(1).max(120),
});

export type RenderScene = z.infer<typeof renderSceneSchema>;
export type RenderManifest = z.infer<typeof renderManifestSchema>;
