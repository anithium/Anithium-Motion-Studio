import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import type { AiProviderAdapter } from "./ai-provider.js";
import { geminiProvider } from "./providers/gemini.provider.js";

const providers: Record<string, AiProviderAdapter> = {
  gemini: geminiProvider,
};

/**
 * Provider selection is task-agnostic: the same configured provider/key pool
 * serves storyboard planning and speech generation. New providers implement
 * AiProviderAdapter once; tasks do not need provider-specific API keys.
 */
export function getAiProvider(): AiProviderAdapter {
  const provider = providers[env.AI_PROVIDER];
  if (!provider) {
    throw new AppError(
      503,
      "AI_PROVIDER_UNSUPPORTED",
      "The configured AI provider is not installed. Choose a supported provider in the API environment.",
    );
  }
  return provider;
}
