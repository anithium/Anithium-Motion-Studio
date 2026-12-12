import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { errorHandler } from "./middleware/error-handler.js";
import { projectRouter } from "./modules/projects/project.routes.js";
import { renderJobRouter } from "./modules/render-jobs/render-job.routes.js";
import { assetRouter } from "./modules/assets/asset.routes.js";

export function createApp(webOrigin: string): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: webOrigin }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/v1/health", (_request, response) => {
    response.status(200).json({
      status: "ok",
      service: "anithium-motion-studio-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/v1/projects", projectRouter);
  app.use("/api/v1/render-jobs", renderJobRouter);
  app.use("/api/v1/assets", assetRouter);

  app.use((_request, response) => {
    response.status(404).json({
      error: { code: "NOT_FOUND", message: "The requested resource was not found." },
    });
  });

  app.use(errorHandler);
  return app;
}
