import { z } from "zod";

export const storyboardPlatformSchema = z.enum(["INSTAGRAM_REELS", "YOUTUBE_SHORTS", "LINKEDIN", "X", "GENERAL"]);
export const storyboardToneSchema = z.enum(["PROFESSIONAL", "EDUCATIONAL", "BOLD", "STORYTELLING", "PLAYFUL"]);
export const storyboardLanguageSchema = z.enum(["ENGLISH", "HINDI", "HINGLISH"]);
export const storyboardSourceTypeSchema = z.enum(["TOPIC", "SCRIPT"]);
export const storyboardMotionStyleSchema = z.enum(["KINETIC_EDITORIAL", "TECH_EXPLAINER", "DATA_STORY", "ABSTRACT_TECH"]);
export const storyboardMotionIntensitySchema = z.enum(["CALM", "DYNAMIC", "HIGH_ENERGY"]);
export const storyboardPresenterModeSchema = z.enum(["NONE", "ANIME_HOST"]);

export const generateStoryboardInputSchema = z.object({
  sourceType: storyboardSourceTypeSchema.default("TOPIC"),
  topic: z.string().trim().max(1200).optional().default(""),
  sourceScript: z.string().trim().max(6000).optional().default(""),
  objective: z.string().trim().max(500).optional().default("Educate the audience and make the key idea memorable."),
  audience: z.string().trim().max(300).optional().default("Technology-aware social media audience"),
  platform: storyboardPlatformSchema.default("INSTAGRAM_REELS"),
  targetDurationSeconds: z.number().int().min(15).max(90).default(30),
  language: storyboardLanguageSchema.default("ENGLISH"),
  tone: storyboardToneSchema.default("PROFESSIONAL"),
  motionStyle: storyboardMotionStyleSchema.default("KINETIC_EDITORIAL"),
  motionIntensity: storyboardMotionIntensitySchema.default("DYNAMIC"),
  presenterMode: storyboardPresenterModeSchema.default("NONE"),
  callToAction: z.string().trim().max(180).optional().default("Follow ANITHIUM for practical technology insights."),
}).superRefine((input, context) => {
  if (input.sourceType === "TOPIC" && input.topic.length < 8) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["topic"], message: "Enter a topic or brief with at least 8 characters." });
  }
  if (input.sourceType === "SCRIPT" && input.sourceScript.length < 30) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["sourceScript"], message: "Paste a script with at least 30 characters." });
  }
});

export const generatedStoryboardSceneSchema = z.object({
  title: z.string().trim().min(1).max(120),
  headline: z.string().trim().min(2).max(90),
  body: z.string().trim().max(240),
  kicker: z.string().trim().max(100),
  narration: z.string().trim().min(1).max(1200),
  visualType: z.enum(["KINETIC_TYPOGRAPHY", "ANIMATED_INTERFACE", "DIAGRAM", "OBJECT_ANIMATION"]),
  visualBrief: z.string().trim().max(3000),
  durationSeconds: z.number().int().min(1).max(120),
});

export const generatedStoryboardSchema = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1).max(500),
  hook: z.string().trim().min(1).max(240),
  script: z.string().trim().min(1).max(6000),
  scenes: z.array(generatedStoryboardSceneSchema).min(3).max(12),
});

export type StoryboardPlatformValue = z.infer<typeof storyboardPlatformSchema>;
export type StoryboardToneValue = z.infer<typeof storyboardToneSchema>;
export type StoryboardLanguageValue = z.infer<typeof storyboardLanguageSchema>;
export type StoryboardSourceTypeValue = z.infer<typeof storyboardSourceTypeSchema>;
export type StoryboardMotionStyleValue = z.infer<typeof storyboardMotionStyleSchema>;
export type StoryboardMotionIntensityValue = z.infer<typeof storyboardMotionIntensitySchema>;
export type StoryboardPresenterModeValue = z.infer<typeof storyboardPresenterModeSchema>;
export type GenerateStoryboardInput = z.infer<typeof generateStoryboardInputSchema>;
export type GeneratedStoryboardScene = z.infer<typeof generatedStoryboardSceneSchema>;
export type GeneratedStoryboard = z.infer<typeof generatedStoryboardSchema>;
