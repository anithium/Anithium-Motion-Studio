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
    };

export interface AiProviderAdapter {
  readonly id: string;
  isConfigured(): boolean;
  generate(request: AiGenerationRequest, timeoutMs: number): Promise<Response>;
}
