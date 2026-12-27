import "dotenv/config";
import { z } from "zod";

const localAuthSecret = "local-development-only-change-this-secret-value";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(Number(process.env.PORT ?? 4000)),
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(32).default(localAuthSecret),
  WORKSPACE_PASSWORD: z.string().default(""),
  AUTH_SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  AUTH_COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).default("lax"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
  MEDIA_LOCAL_DIRECTORY: z.string().default("../../storage/media"),
  MEDIA_UPLOAD_TEMP_DIRECTORY: z.string().default("../../storage/tmp/uploads"),
  RENDER_OUTPUT_DIRECTORY: z.string().default("../../storage/renders"),
  RENDER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(4),
  RENDER_POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(30000).default(1500),
  AI_PROVIDER: z.enum(["gemini"]).default("gemini"),
  GEMINI_API_KEYS: z.string().default(""),
  GEMINI_API_PROJECT_IDS: z.string().default(""),
  WHISPER_CPP_PATH: z.string().trim().default(""),
  WHISPER_MODEL_PATH: z.string().trim().default(""),
  WHISPER_THREADS: z.coerce.number().int().min(1).max(32).default(2),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_TTS_MODEL: z.string().trim().min(1).default("gemini-3.8-flash-tts"),
  GEMINI_TTS_TIMEOUT_MS: z.coerce.number().int().min(10000).max(300000).default(180000),
  GEMINI_IMAGE_MODEL: z.string().trim().min(1).default("gemini-nano-banana-3"),
  GEMINI_API_TIMEOUT_MS: z.coerce.number().int().min(10000).max(180000).default(90000),
  GEMINI_IMAGE_TIMEOUT_MS: z.coerce.number().int().min(10000).max(300000).default(180000),
  GOOGLE_CLOUD_PROJECT_ID: z.string().trim().default(""),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().trim().default(""),
  LYRIA_MUSIC_MODEL: z.string().trim().min(1).default("lyria-3-pro-preview"),
  LYRIA_MUSIC_TIMEOUT_MS: z.coerce.number().int().min(10000).max(300000).default(180000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid API environment configuration:", parsed.error.flatten().fieldErrors);
  throw new Error("API environment configuration is invalid.");
}

if (parsed.data.NODE_ENV === "production") {
  if (parsed.data.WORKSPACE_PASSWORD.length < 12) {
    throw new Error("WORKSPACE_PASSWORD must contain at least 12 characters in production.");
  }
  if (parsed.data.AUTH_SECRET === localAuthSecret || parsed.data.AUTH_SECRET.toLowerCase().includes("replace-with")) {
    throw new Error("Set AUTH_SECRET to a unique random value before production deployment.");
  }
}

export const env = parsed.data;
