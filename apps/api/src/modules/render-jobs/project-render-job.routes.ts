import { Router } from "express";
import {
  createProjectRenderJob,
  listProjectRenderJobs,
} from "./render-job.controller.js";

export const projectRenderJobRouter: Router = Router({ mergeParams: true });

projectRenderJobRouter.get("/", listProjectRenderJobs);
projectRenderJobRouter.post("/", createProjectRenderJob);
