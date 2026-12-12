import type { RequestHandler } from "express";
import {
  createProjectInputSchema,
  listProjectsQuerySchema,
  updateProjectInputSchema,
} from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import * as projectService from "./project.service.js";

function parseProjectId(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 64) {
    throw new AppError(400, "INVALID_PROJECT_ID", "A valid project ID is required.");
  }
  return value;
}

export const listProjects: RequestHandler = async (request, response) => {
  const query = listProjectsQuerySchema.parse(request.query);
  const result = await projectService.listProjects(query);

  response.status(200).json({
    data: result.items,
    meta: result.pagination,
  });
};

export const createProject: RequestHandler = async (request, response) => {
  const input = createProjectInputSchema.parse(request.body);
  const project = await projectService.createProject(input);

  response.status(201).json({ data: project });
};

export const getProject: RequestHandler = async (request, response) => {
  const project = await projectService.getProject(parseProjectId(request.params.projectId));
  response.status(200).json({ data: project });
};

export const updateProject: RequestHandler = async (request, response) => {
  const projectId = parseProjectId(request.params.projectId);
  const input = updateProjectInputSchema.parse(request.body);
  const project = await projectService.updateProject(projectId, input);

  response.status(200).json({ data: project });
};

export const permanentlyDeleteProject: RequestHandler = async (request, response) => {
  const result = await projectService.permanentlyDeleteProject(parseProjectId(request.params.projectId));
  response.status(200).json({ data: result });
};

export const archiveProject: RequestHandler = async (request, response) => {
  const project = await projectService.archiveProject(parseProjectId(request.params.projectId));
  response.status(200).json({ data: project });
};
