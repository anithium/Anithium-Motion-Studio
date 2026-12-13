import type { RequestHandler } from "express";
import { AppError } from "../../errors/app-error.js";
import { autoGenerateProjectVisualLayers } from "./auto-visual-layer.service.js";

export const generateProjectVisualLayers: RequestHandler = async (request, response) => {
  const projectId = request.params.projectId;
  if (typeof projectId !== "string" || projectId.trim().length === 0 || projectId.length > 64) {
    throw new AppError(400, "INVALID_PROJECT_ID", "A valid project ID is required.");
  }
  const result = await autoGenerateProjectVisualLayers(projectId);
  response.status(200).json({ data: result });
};
