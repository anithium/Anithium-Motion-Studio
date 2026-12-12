import { Router } from "express";
import { downloadRenderJob, getRenderJob } from "./render-job.controller.js";

export const renderJobRouter: Router = Router();

renderJobRouter.get("/:renderJobId/download", downloadRenderJob);
renderJobRouter.get("/:renderJobId", getRenderJob);
