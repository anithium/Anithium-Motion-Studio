import type { RequestHandler } from "express";
import { AppError } from "../../errors/app-error.js";
import { autoGenerateProjectAudio } from "./auto-audio.service.js";

export const generateProjectAudio: RequestHandler = async (request, response) => {
  const projectId = request.params.projectId;
  if (typeof projectId !== "string" || projectId.trim().length === 0 || projectId.length > 64) {
    throw new AppError(400, "INVALID_PROJECT_ID", "A valid project ID is required.");
  }
  const result = await autoGenerateProjectAudio(projectId);
  response.status(200).json({ data: result });
};
