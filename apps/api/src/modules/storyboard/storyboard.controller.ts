import type { RequestHandler } from "express";
import { generateStoryboardInputSchema, projectAspectRatioSchema } from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import { getProject } from "../projects/project.service.js";
import { generateProjectStoryboard } from "./storyboard.service.js";

function parseProjectId(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 64) {
    throw new AppError(400, "INVALID_PROJECT_ID", "A valid project ID is required.");
  }
  return value;
}

export const generateStoryboard: RequestHandler = async (request, response) => {
  const projectId = parseProjectId(request.params.projectId);
  const input = generateStoryboardInputSchema.parse(request.body);
  const project = await getProject(projectId);
  const aspectRatio = projectAspectRatioSchema.parse(project.aspectRatio);
  const result = await generateProjectStoryboard(input, aspectRatio);
  response.status(200).json({ data: result });
};
