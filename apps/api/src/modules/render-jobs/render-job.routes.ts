import { Router } from "express";
import { cancelRenderJob, downloadRenderJob, getRenderJob, previewRenderJob } from "./render-job.controller.js";

export const renderJobRouter: Router = Router();

renderJobRouter.post("/:renderJobId/cancel", cancelRenderJob);

renderJobRouter.get("/:renderJobId/download", downloadRenderJob);
renderJobRouter.get("/:renderJobId/preview", previewRenderJob);
renderJobRouter.get("/:renderJobId", getRenderJob);
