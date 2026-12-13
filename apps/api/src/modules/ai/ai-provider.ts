export type AiGenerationRequest =
  | {
      task: "structured-text";
      model: string;
      prompt: string;
      schema: Record<string, unknown>;
    }
  | {
      task: "speech";
      model: string;
      text: string;
      voice: string;
      style: string;
    }
  | {
      task: "image";
      model: string;
      prompt: string;
      aspectRatio: "9:16" | "16:9" | "1:1";
      transparentBackground?: boolean;
    };

export interface AiProviderAdapter {
  readonly id: string;
  isConfigured(): boolean;
  generate(request: AiGenerationRequest, timeoutMs: number): Promise<Response>;
}
