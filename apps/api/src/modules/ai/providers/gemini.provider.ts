import { env } from "../../../config/env.js";
import { AppError } from "../../../errors/app-error.js";
import type { AiGenerationRequest, AiProviderAdapter } from "../ai-provider.js";

export type GeminiCredential = {
  apiKey: string;
  projectId: string;
};

export function parseGeminiCredentialPool(
  primaryKey: string,
  additionalKeys: string,
  projectIds: string,
): GeminiCredential[] {
  const keys = [primaryKey, ...additionalKeys.split(",")]
    .map((key) => key.trim())
    .filter(Boolean);
  if (keys.length === 0) return [];

  const ids = projectIds.split(",").map((id) => id.trim());
  if (keys.length === 1) {
    return [{ apiKey: keys[0]!, projectId: ids[0] || "primary" }];
  }

  // Quotas are project-scoped, not key-scoped. Additional keys are only
  // failover candidates when each key is explicitly mapped to its own project.
  if (ids.length !== keys.length || ids.some((id) => !id)) {
    console.warn(
      "Gemini key pool disabled: provide one distinct GEMINI_API_PROJECT_IDS entry for each configured API key.",
    );
    return [{ apiKey: keys[0]!, projectId: ids[0] || "primary" }];
  }

  const seenProjects = new Set<string>();
  const credentials: GeminiCredential[] = [];
  for (const [index, apiKey] of keys.entries()) {
    const projectId = ids[index]!;
    if (seenProjects.has(projectId)) continue;
    seenProjects.add(projectId);
    credentials.push({ apiKey, projectId });
  }
  return credentials;
}

export function buildGeminiInteractionBody(request: AiGenerationRequest): Record<string, unknown> {
  if (request.task === "structured-text") {
    return {
      model: request.model,
      input: request.prompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: request.schema,
      },
    };
  }

  if (request.task === "speech") {
    const transcriptPart: Record<string, unknown> = {
      type: "text",
      text: request.text,
    };
    if (request.style.trim()) {
      transcriptPart.annotations = [{
        type: "speech_metadata",
        style: request.style.trim(),
      }];
    }
    return {
      model: request.model,
      input: [{
        type: "user_input",
        content: [transcriptPart],
      }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: request.voice }] },
    };
  }

  return {
    model: request.model,
    input: [{ type: "text", text: request.prompt }],
    response_format: {
      type: "image",
      mime_type: "image/png",
      ...(request.transparentBackground ? { background: "transparent" } : {}),
      aspect_ratio: request.transparentBackground ? "1:1" : request.aspectRatio,
      image_size: request.transparentBackground ? "2K" : "1K",
    },
  };
}

export type GeminiProviderOptions = {
  /** Injectable so failover behavior can be tested without live API calls. */
  loadCredentials?: () => GeminiCredential[];
  fetchImpl?: typeof fetch;
  warningLogger?: (message: string) => void;
};

export class GeminiProvider implements AiProviderAdapter {
  readonly id = "gemini";
  private readonly loadCredentials: () => GeminiCredential[];
  private readonly fetchImpl: typeof fetch;
  private readonly warningLogger: (message: string) => void;

  constructor(options: GeminiProviderOptions = {}) {
    this.loadCredentials = options.loadCredentials ?? (() =>
      parseGeminiCredentialPool(
        env.GEMINI_API_KEY,
        env.GEMINI_API_KEYS,
        env.GEMINI_API_PROJECT_IDS,
      ));
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.warningLogger = options.warningLogger ?? ((message) => console.warn(message));
  }

  isConfigured(): boolean {
    return this.loadCredentials().length > 0;
  }

  async generate(request: AiGenerationRequest, timeoutMs: number): Promise<Response> {
    const credentials = this.loadCredentials();
    if (credentials.length === 0) {
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "Add GEMINI_API_KEY to the API environment to enable AI generation.",
      );
    }

    const body = JSON.stringify(buildGeminiInteractionBody(request));
    let lastResponse: Response | undefined;

    for (const [index, credential] of credentials.entries()) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await this.fetchImpl("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": credential.apiKey,
            "Api-Revision": "2026-05-20",
          },
          body,
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new AppError(504, "AI_PROVIDER_TIMEOUT", "The AI provider request timed out. Please retry.");
        }
        throw new AppError(502, "AI_PROVIDER_UNAVAILABLE", "Unable to connect to the configured AI provider.");
      } finally {
        clearTimeout(timeout);
      }

      lastResponse = response;
      const canFailOver = response.status === 401 || response.status === 403 || response.status === 429;
      if (response.ok || !canFailOver || index === credentials.length - 1) {
        return response;
      }

      this.warningLogger(
        "Gemini project credential " + (index + 1) + " returned HTTP " + response.status +
        "; trying the next configured Google project.",
      );
      await response.body?.cancel().catch(() => undefined);
    }

    if (!lastResponse) {
      throw new AppError(503, "AI_PROVIDER_NOT_CONFIGURED", "No usable Gemini API credentials are configured.");
    }
    return lastResponse;
  }
}

export const geminiProvider = new GeminiProvider();
