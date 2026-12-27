import { z } from "zod";
import { projectSceneVisualTypeSchema } from "./project.js";
import { visualTemplateIdSchema } from "./visual-templates.js";

export const timedCaptionSegmentSchema = z.object({
  text: z.string().trim().min(1).max(240),
  startSeconds: z.number().min(0),
  endSeconds: z.number().positive(),
}).superRefine((segment, context) => {
  if (segment.endSeconds <= segment.startSeconds) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endSeconds"],
      message: "Caption end time must be greater than its start time.",
    });
  }
});

const projectVoiceoverAlignmentSceneSchema = z.object({
  sceneId: z.string().trim().min(1).max(80),
  durationFrames: z.number().int().positive().max(10800),
  captionSegments: z.array(timedCaptionSegmentSchema).max(1200),
});

export const projectVoiceoverAlignmentSchema = z.object({
  version: z.literal(1),
  fps: z.number().int().min(12).max(60),
  scenes: z.array(projectVoiceoverAlignmentSceneSchema).min(1).max(40),
}).superRefine((alignment, context) => {
  const sceneIds = alignment.scenes.map((scene) => scene.sceneId);
  if (new Set(sceneIds).size !== sceneIds.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["scenes"],
      message: "Voiceover alignment scene IDs must be unique.",
    });
  }

  alignment.scenes.forEach((scene, sceneIndex) => {
    let previousEnd = 0;
    const sceneDuration = scene.durationFrames / alignment.fps;
    scene.captionSegments.forEach((caption, captionIndex) => {
      if (caption.startSeconds < previousEnd - 0.001) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scenes", sceneIndex, "captionSegments", captionIndex, "startSeconds"],
          message: "Word-level captions must be ordered and may not overlap.",
        });
      }
      if (caption.endSeconds > sceneDuration + 0.001) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scenes", sceneIndex, "captionSegments", captionIndex, "endSeconds"],
          message: "A word caption must finish within its scene duration.",
        });
      }
      previousEnd = caption.endSeconds;
    });
  });
});

export type ProjectVoiceoverAlignment = z.infer<typeof projectVoiceoverAlignmentSchema>;

const safeImageStorageKeySchema = z.string().min(1).max(500).refine(
  (key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\"),
  { message: "Visual layer storage keys must be relative and may not contain traversal segments." },
);

export const renderVisualLayerSchema = z.object({
  id: z.string().min(1).max(64),
  storageKey: safeImageStorageKeySchema,
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  role: z.enum(["STICKER", "ICON", "OVERLAY"]).default("STICKER"),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0.05).max(1),
  height: z.number().min(0.05).max(1),
  rotation: z.number().min(-180).max(180).default(0),
  opacity: z.number().min(0).max(1).default(1),
  startSeconds: z.number().min(0).max(180).default(0),
  durationSeconds: z.number().positive().max(180),
  entrance: z.enum(["NONE", "FADE", "POP", "SCALE_IN", "SLIDE_UP", "SLIDE_LEFT", "ROTATE_IN"]).default("POP"),
  loop: z.enum(["NONE", "FLOAT", "PULSE", "ORBIT"]).default("NONE"),
  exit: z.enum(["NONE", "FADE", "SCALE_OUT", "SLIDE_DOWN"]).default("FADE"),
}).superRefine((layer, context) => {
  if (layer.x + layer.width > 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["width"], message: "A visual layer must stay inside the canvas horizontally." });
  }
  if (layer.y + layer.height > 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["height"], message: "A visual layer must stay inside the canvas vertically." });
  }
  if (layer.startSeconds + layer.durationSeconds > 180) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["durationSeconds"], message: "A visual layer must finish within the three-minute reel limit." });
  }
});

export const renderSceneSchema = z.object({
  id: z.string().min(1).max(80),
  visualType: projectSceneVisualTypeSchema.default("KINETIC_TYPOGRAPHY"),
  kicker: z.string().max(100).optional(),
  headline: z.string().min(1).max(160),
  body: z.string().max(240).optional(),
  narration: z.string().max(6000).optional(),
  visualDirection: z.string().max(3000).optional(),
  captionSegments: z.array(timedCaptionSegmentSchema).max(1200).optional(),
  durationFrames: z.number().int().positive().max(10800),
  visualLayers: z.array(renderVisualLayerSchema).max(5).optional()
    .refine((layers) => layers === undefined || new Set(layers.map((layer) => layer.id)).size === layers.length, {
      message: "Visual layer IDs must be unique within a scene.",
    }),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  imageAsset: z.object({
    storageKey: z.string().min(1).max(500).refine((key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\"), {
      message: "Image storage keys must be relative and may not contain traversal segments.",
    }),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  }).optional(),
  videoAsset: z.object({
    storageKey: z.string().min(1).max(500).refine((key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\"), {
      message: "Video storage keys must be relative and may not contain traversal segments.",
    }),
    mimeType: z.enum(["video/mp4", "video/webm"]),
  }).optional(),
  audioAsset: z.object({
    storageKey: z.string().min(1).max(500).refine((key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\"), {
      message: "Audio storage keys must be relative and may not contain traversal segments.",
    }),
    mimeType: z.enum(["audio/mpeg", "audio/wav", "audio/x-wav", "audio/aac", "audio/mp4"]),
  }).optional(),
});

export const renderManifestSchema = z.object({
  version: z.literal(1),
  width: z.number().int().min(360).max(3840),
  height: z.number().int().min(360).max(3840),
  fps: z.number().int().min(12).max(60),
  visualTemplate: visualTemplateIdSchema.default("NOIR_EDITORIAL"),
  voiceoverTrack: z.object({
    storageKey: z.string().min(1).max(500).refine((key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\"), {
      message: "Voiceover storage keys must be relative and may not contain traversal segments.",
    }),
    mimeType: z.enum(["audio/wav", "audio/x-wav"]),
    durationSeconds: z.number().positive().max(180).optional(),
  }).optional(),
  musicTrack: z.object({
    storageKey: z.string().min(1).max(500).refine((key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\"), {
      message: "Music storage keys must be relative and may not contain traversal segments.",
    }),
    mimeType: z.enum(["audio/mpeg", "audio/wav", "audio/x-wav", "audio/aac", "audio/mp4"]),
    volume: z.number().min(0).max(1).default(0.16),
    fadeInSeconds: z.number().min(0).max(10).default(1.5),
    fadeOutSeconds: z.number().min(0).max(10).default(2),
  }).optional(),
  audioLayers: z.array(z.object({
    id: z.string().min(1).max(64),
    storageKey: z.string().min(1).max(500).refine((key) => !key.startsWith("/") && !key.includes("..") && !key.includes("\\\\"), {
      message: "Audio layer storage keys must be relative and may not contain traversal segments.",
    }),
    mimeType: z.enum(["audio/mpeg", "audio/wav", "audio/x-wav", "audio/aac", "audio/mp4"]),
    kind: z.enum(["SFX", "AMBIENCE"]).default("SFX"),
    startSeconds: z.number().min(0).max(180),
    durationSeconds: z.number().positive().max(180),
    volume: z.number().min(0).max(1),
    fadeInSeconds: z.number().min(0).max(10).default(0),
    fadeOutSeconds: z.number().min(0).max(10).default(0),
  }).superRefine((layer, context) => {
    if (layer.fadeInSeconds + layer.fadeOutSeconds > layer.durationSeconds) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["fadeOutSeconds"], message: "Audio fades cannot exceed the layer duration." });
    }
    if (layer.startSeconds + layer.durationSeconds > 180) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["durationSeconds"], message: "Audio layers must finish within the three-minute render limit." });
    }
  })).max(12).optional(),
  scenes: z.array(renderSceneSchema).min(1).max(120),
}).superRefine((manifest, context) => {
  if (manifest.width % 2 !== 0 || manifest.height % 2 !== 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Video width and height must be even numbers for H.264 yuv420p output.",
    });
  }

  const totalFrames = manifest.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
  if (totalFrames > manifest.fps * 180) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A render manifest cannot exceed three minutes.",
    });
  }

  const videoAssetKeys = new Set(
    manifest.scenes.flatMap((scene) => scene.videoAsset ? [scene.videoAsset.storageKey] : []),
  );
  if (videoAssetKeys.size > 5) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A render can use no more than five distinct video clips.",
    });
  }

  const audioAssetKeys = new Set(
    manifest.scenes.flatMap((scene) => scene.audioAsset ? [scene.audioAsset.storageKey] : []),
  );
  if (audioAssetKeys.size > 20) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A render can use no more than twenty distinct scene audio clips.",
    });
  }

  const allAudioKeys = new Set([
    ...audioAssetKeys,
    ...(manifest.voiceoverTrack ? [manifest.voiceoverTrack.storageKey] : []),
    ...(manifest.musicTrack ? [manifest.musicTrack.storageKey] : []),
    ...(manifest.audioLayers ?? []).map((layer) => layer.storageKey),
  ]);
  if (allAudioKeys.size > 34) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A render can use up to twenty scene audio clips, one voiceover, one music track and twelve sound-effect layers.",
    });
  }

  const visualLayerAssetKeys = new Set(
    manifest.scenes.flatMap((scene) => (scene.visualLayers ?? []).map((layer) => layer.storageKey)),
  );
  if (visualLayerAssetKeys.size > 40) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A reel can use no more than forty distinct foreground visual-layer images.",
    });
  }

  for (const [index, scene] of manifest.scenes.entries()) {
    if (scene.imageAsset && scene.videoAsset) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scenes", index, "videoAsset"],
        message: "A scene can use one background image or one background video, not both.",
      });
    }
  }
});

export type RenderVisualLayer = z.infer<typeof renderVisualLayerSchema>;
export type RenderScene = z.infer<typeof renderSceneSchema>;
export type RenderManifest = z.infer<typeof renderManifestSchema>;
