import type { RequestHandler } from "express";
import { AppError } from "../../errors/app-error.js";
import { autoDiscoverProjectAssets } from "./auto-asset.service.js";

function parseProjectId(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 64) {
    throw new AppError(400, "INVALID_PROJECT_ID", "A valid project ID is required.");
  }
  return value;
}

export const discoverProjectAssets: RequestHandler = async (request, response) => {
  const projectId = parseProjectId(request.params.projectId);
  const result = await autoDiscoverProjectAssets(projectId);
  response.status(200).json({ data: result });
};
