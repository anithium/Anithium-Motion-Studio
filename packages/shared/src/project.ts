import { z } from "zod";

export const projectStatusSchema = z.enum([
  "DRAFT",
  "PLANNING",
  "READY_FOR_REVIEW",
  "APPROVED",
  "ARCHIVED",
]);

export const editableProjectStatusSchema = z.enum([
  "DRAFT",
  "PLANNING",
  "READY_FOR_REVIEW",
  "APPROVED",
]);

export const projectAspectRatioSchema = z.enum(["9:16", "16:9", "1:1"]);

export const projectSceneVisualTypeSchema = z.enum([
  "KINETIC_TYPOGRAPHY",
  "ANIMATED_INTERFACE",
  "DIAGRAM",
  "OBJECT_ANIMATION",
  "IMAGE",
  "VIDEO",
]);

export const projectSceneInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  headline: z.string().trim().max(160).optional(),
  body: z.string().trim().max(240).optional(),
  kicker: z.string().trim().max(100).optional(),
  narration: z.string().max(6000).default(""),
  visualType: projectSceneVisualTypeSchema.default("KINETIC_TYPOGRAPHY"),
  visualBrief: z.string().trim().max(3000).optional(),
  durationSeconds: z.number().min(1).max(120).default(5),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  assetIds: z.array(z.string().trim().min(1).max(64)).max(8).default([]).refine((ids) => new Set(ids).size === ids.length, { message: "Scene assets must be unique." }),
});


export const projectAudioLayerInputSchema = z.object({
  id: z.string().trim().min(1).max(64),
  assetId: z.string().trim().min(1).max(64),
  kind: z.enum(["SFX", "AMBIENCE"]).default("SFX"),
  startSeconds: z.number().min(0).max(180),
  durationSeconds: z.number().positive().max(180),
  volume: z.number().min(0).max(1),
  fadeInSeconds: z.number().min(0).max(10).default(0),
  fadeOutSeconds: z.number().min(0).max(10).default(0),
}).superRefine((layer, context) => {
  if (layer.fadeInSeconds + layer.fadeOutSeconds > layer.durationSeconds) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fadeOutSeconds"],
      message: "The combined audio fades cannot exceed the layer duration.",
    });
  }
  if (layer.startSeconds + layer.durationSeconds > 180) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["durationSeconds"],
      message: "An audio layer must finish within the three-minute reel limit.",
    });
  }
});

export const createProjectInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(4000).nullable().optional(),
  aspectRatio: projectAspectRatioSchema.default("9:16"),
  scenes: z.array(projectSceneInputSchema).max(40).default([]),
});

export const updateProjectInputSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  aspectRatio: projectAspectRatioSchema.optional(),
  status: editableProjectStatusSchema.optional(),
  backgroundMusicAssetId: z.string().trim().min(1).max(64).nullable().optional(),
  backgroundMusicVolume: z.number().min(0).max(1).optional(),
  backgroundMusicFadeInSeconds: z.number().min(0).max(10).optional(),
  backgroundMusicFadeOutSeconds: z.number().min(0).max(10).optional(),
  audioLayers: z.array(projectAudioLayerInputSchema).max(12).optional()
    .refine((layers) => layers === undefined || new Set(layers.map((layer) => layer.id)).size === layers.length, {
      message: "Audio layer IDs must be unique.",
    }),
  expectedVersion: z.number().int().positive().optional(),
  scenes: z.array(projectSceneInputSchema).max(40).optional(),
}).refine(
  (value) => Object.entries(value).some(([key, entry]) => key !== "expectedVersion" && entry !== undefined),
  { message: "At least one project field must be provided." },
);

export const listProjectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().min(1).max(100).optional(),
  status: projectStatusSchema.optional(),
});

export type ProjectStatusValue = z.infer<typeof projectStatusSchema>;
export type ProjectAspectRatio = z.infer<typeof projectAspectRatioSchema>;
export type ProjectSceneInput = z.infer<typeof projectSceneInputSchema>;
export type ProjectAudioLayerInput = z.infer<typeof projectAudioLayerInputSchema>;
export type CreateProjectInput = z.infer<typeof createProjectInputSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectInputSchema>;
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
