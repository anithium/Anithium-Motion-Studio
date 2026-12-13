import { access } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve } from "node:path";
import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import * as renderJobService from "./render-job.service.js";

function parseId(value: string | string[] | undefined, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 64) {
    throw new AppError(400, "INVALID_ID", "A valid " + label + " is required.");
  }
  return value;
}

async function resolveCompletedRenderFile(renderJobId: string): Promise<{ filePath: string; fileName: string }> {
  const job = await renderJobService.getRenderJob(renderJobId);

  if (job.status !== "COMPLETED" || !job.outputStorageKey) {
    throw new AppError(409, "RENDER_NOT_READY", "This video is not ready to view or download yet.");
  }

  const outputDirectory = resolve(env.RENDER_OUTPUT_DIRECTORY);
  const filePath = resolve(outputDirectory, job.outputStorageKey);
  const relativePath = relative(outputDirectory, filePath);

  if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new AppError(500, "RENDER_PATH_INVALID", "The render output path is invalid.");
  }

  try {
    await access(filePath);
  } catch {
    throw new AppError(404, "RENDER_FILE_NOT_FOUND", "The rendered video file could not be found.");
  }

  return { filePath, fileName: basename(filePath) };
}

export const createProjectRenderJob: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  const job = await renderJobService.createProjectRenderJob(projectId);
  response.status(202).json({ data: job });
};

export const listProjectRenderJobs: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  const jobs = await renderJobService.listProjectRenderJobs(projectId);
  response.status(200).json({ data: jobs });
};

export const getRenderJob: RequestHandler = async (request, response) => {
  const renderJobId = parseId(request.params.renderJobId, "render job ID");
  const job = await renderJobService.getRenderJob(renderJobId);
  response.status(200).json({ data: job });
};

export const downloadRenderJob: RequestHandler = async (request, response, next) => {
  const renderJobId = parseId(request.params.renderJobId, "render job ID");
  const file = await resolveCompletedRenderFile(renderJobId);

  response.download(file.filePath, file.fileName, (error) => {
    if (error && !response.headersSent) next(error);
  });
};

export const previewRenderJob: RequestHandler = async (request, response, next) => {
  const renderJobId = parseId(request.params.renderJobId, "render job ID");
  const file = await resolveCompletedRenderFile(renderJobId);

  response.type("video/mp4");
  response.setHeader("Content-Disposition", `inline; filename="${file.fileName}"`);
  response.sendFile(file.filePath, (error) => {
    if (error && !response.headersSent) next(error);
  });
};

export const cancelRenderJob: RequestHandler = async (request, response) => {
  const renderJobId = parseId(request.params.renderJobId, "render job ID");
  const job = await renderJobService.cancelRenderJob(renderJobId);
  response.status(200).json({ data: job });
};
