import { Router } from "express";
import { downloadRenderJob, getRenderJob, previewRenderJob } from "./render-job.controller.js";

export const renderJobRouter: Router = Router();


renderJobRouter.get("/:renderJobId/download", downloadRenderJob);
renderJobRouter.get("/:renderJobId/preview", previewRenderJob);
renderJobRouter.get("/:renderJobId", getRenderJob);
