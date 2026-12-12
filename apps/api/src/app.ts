import cors from "cors";
import express, { type Express, type RequestHandler } from "express";
import helmet from "helmet";
import { AppError } from "./errors/app-error.js";
import { errorHandler } from "./middleware/error-handler.js";
import { requireWorkspaceSession } from "./middleware/workspace-auth.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { projectRouter } from "./modules/projects/project.routes.js";
import { renderJobRouter } from "./modules/render-jobs/render-job.routes.js";
import { assetRouter } from "./modules/assets/asset.routes.js";

export function createApp(webOrigin: string): Express {
  const app = express();
  const verifyTrustedOrigin: RequestHandler = (request, _response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      next();
      return;
    }

    const origin = request.get("origin");
    if (!origin) {
      next();
      return;
    }

    try {
      if (new URL(origin).origin !== new URL(webOrigin).origin) {
        next(new AppError(403, "ORIGIN_NOT_ALLOWED", "This request origin is not allowed."));
        return;
      }
    } catch {
      next(new AppError(403, "ORIGIN_NOT_ALLOWED", "This request origin is not allowed."));
      return;
    }
    next();
  };

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: webOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/v1/health", (_request, response) => {
    response.status(200).json({
      status: "ok",
      service: "anithium-motion-studio-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/v1/auth", verifyTrustedOrigin, authRouter);
  app.use("/api/v1/projects", verifyTrustedOrigin, requireWorkspaceSession, projectRouter);
  app.use("/api/v1/render-jobs", verifyTrustedOrigin, requireWorkspaceSession, renderJobRouter);
  app.use("/api/v1/assets", verifyTrustedOrigin, requireWorkspaceSession, assetRouter);

  app.use((_request, response) => {
    response.status(404).json({
      error: { code: "NOT_FOUND", message: "The requested resource was not found." },
    });
  });

  app.use(errorHandler);
  return app;
}
