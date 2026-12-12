import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../../errors/app-error.js";
import { generateProjectVoiceover, generateSceneVoiceover, ttsVoiceNames } from "./speech.service.js";

const generateVoiceoverSchema = z.object({
  narration: z.string().trim().min(1).max(6000),
  voice: z.enum(ttsVoiceNames).default("Iapetus"),
  style: z.string().trim().min(1).max(160).default("clear, natural narration"),
});

function parseId(value: string | string[] | undefined, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 64) {
    throw new AppError(400, "INVALID_ID", "A valid " + label + " is required.");
  }
  return value;
}

export const generateSceneVoiceoverHandler: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  const sceneId = parseId(request.params.sceneId, "scene ID");
  const input = generateVoiceoverSchema.parse(request.body);
  const result = await generateSceneVoiceover(projectId, sceneId, input);
  response.status(201).json({ data: result });
};


const generateProjectVoiceoverSchema = z.object({
  voice: z.enum(ttsVoiceNames).default("Iapetus"),
  style: z.string().trim().min(1).max(160).default("clear, natural Hinglish narration"),
});

export const generateProjectVoiceoverHandler: RequestHandler = async (request, response) => {
  const projectId = parseId(request.params.projectId, "project ID");
  const input = generateProjectVoiceoverSchema.parse(request.body);
  const result = await generateProjectVoiceover(projectId, input);
  response.status(201).json({ data: result });
};
