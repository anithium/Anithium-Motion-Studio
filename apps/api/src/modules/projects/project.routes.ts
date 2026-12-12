import { Router } from "express";
import { projectRenderJobRouter } from "../render-jobs/project-render-job.routes.js";
import { projectAssetRouter } from "../assets/project-asset.routes.js";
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
projectRouter.get("/:projectId", getProject);
projectRouter.patch("/:projectId", updateProject);
projectRouter.post("/:projectId/archive", archiveProject);
