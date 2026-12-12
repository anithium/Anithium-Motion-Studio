import { Router } from "express";
import { projectRenderJobRouter } from "../render-jobs/project-render-job.routes.js";
import { projectAssetRouter } from "../assets/project-asset.routes.js";
import { generateStoryboard } from "../storyboard/storyboard.controller.js";
import { generateProjectVoiceoverHandler, generateSceneVoiceoverHandler } from "../speech/speech.controller.js";
import {
  archiveProject,
  createProject,
  getProject,
  listProjects,
  updateProject,
} from "./project.controller.js";

export const projectRouter: Router = Router();

projectRouter.use("/:projectId/assets", projectAssetRouter);
projectRouter.use("/:projectId/render-jobs", projectRenderJobRouter);
projectRouter.get("/", listProjects);
projectRouter.post("/", createProject);
projectRouter.post("/:projectId/generate-storyboard", generateStoryboard);
projectRouter.post("/:projectId/scenes/:sceneId/generate-voice", generateSceneVoiceoverHandler);
projectRouter.post("/:projectId/generate-voiceover", generateProjectVoiceoverHandler);
projectRouter.get("/:projectId", getProject);
projectRouter.patch("/:projectId", updateProject);
projectRouter.post("/:projectId/archive", archiveProject);
