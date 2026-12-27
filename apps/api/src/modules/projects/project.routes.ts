import { Router } from "express";
import { createFixedWindowRateLimitMiddleware, FixedWindowRateLimiter } from "../../middleware/rate-limit.js";
import { projectRenderJobRouter } from "../render-jobs/project-render-job.routes.js";
import { projectAssetRouter } from "../assets/project-asset.routes.js";
import { generateStoryboard } from "../storyboard/storyboard.controller.js";
import { discoverProjectAssets } from "../assets/auto-asset.controller.js";
import { generateProjectVisualLayers } from "../assets/auto-visual-layer.controller.js";
import { generateProjectAudio } from "../assets/auto-audio.controller.js";
import { generateProjectVoiceoverHandler, generateSceneVoiceoverHandler } from "../speech/speech.controller.js";
import {
  archiveProject,
  createProject,
  getProject,
  listProjects,
  permanentlyDeleteProject,
  updateProject,
} from "./project.controller.js";

export const projectRouter: Router = Router();

const aiGenerationRateLimit = createFixedWindowRateLimitMiddleware(
  new FixedWindowRateLimiter(8, 10 * 60 * 1000),
  "AI_GENERATION_RATE_LIMITED",
  "The workspace has reached its AI generation limit. Wait before generating storyboards, voiceovers, automatic visuals or audio.",
);

projectRouter.use("/:projectId/assets", projectAssetRouter);
projectRouter.use("/:projectId/render-jobs", projectRenderJobRouter);
projectRouter.get("/", listProjects);
projectRouter.post("/", createProject);
projectRouter.post("/:projectId/generate-storyboard", aiGenerationRateLimit, generateStoryboard);
projectRouter.post("/:projectId/auto-assets", aiGenerationRateLimit, discoverProjectAssets);
projectRouter.post("/:projectId/auto-visual-layers", aiGenerationRateLimit, generateProjectVisualLayers);
projectRouter.post("/:projectId/auto-audio", aiGenerationRateLimit, generateProjectAudio);
projectRouter.post("/:projectId/scenes/:sceneId/generate-voice", aiGenerationRateLimit, generateSceneVoiceoverHandler);
projectRouter.post("/:projectId/generate-voiceover", aiGenerationRateLimit, generateProjectVoiceoverHandler);
projectRouter.get("/:projectId", getProject);
projectRouter.patch("/:projectId", updateProject);
projectRouter.post("/:projectId/archive", archiveProject);
projectRouter.delete("/:projectId", permanentlyDeleteProject);
