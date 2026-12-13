import { createSign } from "node:crypto";
import { homedir } from "node:os";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";

type JsonRecord = Record<string, unknown>;

export type GoogleCloudCredentials = JsonRecord & {
  type?: string;
  project_id?: string;
  client_email?: string;
  private_key?: string;
  token_uri?: string;
  client_id?: string;
  client_secret?: string;
  refresh_token?: string;
};

export type GoogleCloudAuthOptions = {
  loadCredentials?: () => Promise<GoogleCloudCredentials | null>;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

type CachedToken = { value: string; expiresAt: number };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function loadDefaultCredentials(): Promise<GoogleCloudCredentials | null> {
  const configuredPath = env.GOOGLE_APPLICATION_CREDENTIALS.trim();
  const defaultPath = resolve(homedir(), ".config/gcloud/application_default_credentials.json");
  const credentialsPath = configuredPath || defaultPath;

  try {
    const contents = await readFile(credentialsPath, "utf8");
    const parsed: unknown = JSON.parse(contents);
    if (!isRecord(parsed)) {
      throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_INVALID", "The Google Cloud credentials file must contain a JSON object.");
    }
    return parsed as GoogleCloudCredentials;
  } catch (error) {
    if (error instanceof AppError) throw error;
    const code = isRecord(error) && typeof error.code === "string" ? error.code : "";
    if (code === "ENOENT" && !configuredPath) return null;
    if (code === "ENOENT") {
      throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_NOT_FOUND", "The file configured by GOOGLE_APPLICATION_CREDENTIALS could not be found.");
    }
    if (error instanceof SyntaxError) {
      throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_INVALID", "The Google Cloud credentials file contains invalid JSON.");
    }
    throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_UNREADABLE", "The Google Cloud credentials file could not be read.");
  }
}

function encodeJwtSegment(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function createServiceAccountJwtAssertion(
  credentials: GoogleCloudCredentials,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const clientEmail = asNonEmptyString(credentials.client_email);
  const privateKey = asNonEmptyString(credentials.private_key);
  const tokenUri = asNonEmptyString(credentials.token_uri) ?? "https://oauth2.googleapis.com/token";

  if (!clientEmail || !privateKey) {
    throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_INVALID", "Service-account credentials must include client_email and private_key.");
  }
  const tokenUrl = new URL(tokenUri);
  if (tokenUrl.protocol !== "https:" || tokenUrl.hostname !== "oauth2.googleapis.com") {
    throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_INVALID", "The service-account token URI is not an approved Google OAuth endpoint.");
  }

  const header = encodeJwtSegment({ alg: "RS256", typ: "JWT" });
  const claims = encodeJwtSegment({
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: tokenUri,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  });
  const unsigned = header + "." + claims;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  return unsigned + "." + signer.sign(privateKey, "base64url");
}

async function readOAuthToken(response: Response): Promise<{ accessToken: string; expiresIn: number }> {
  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok || !isRecord(payload)) {
    const message = isRecord(payload) && isRecord(payload.error)
      ? asNonEmptyString(payload.error_description) ?? asNonEmptyString(payload.error.message)
      : null;
    console.error("Google Cloud OAuth token request failed:", response.status, message ?? "No provider message.");
    throw new AppError(503, "GOOGLE_CLOUD_AUTH_FAILED", "Google Cloud authentication failed. Refresh your Application Default Credentials and try again.");
  }

  const accessToken = asNonEmptyString(payload.access_token);
  const expiresIn = typeof payload.expires_in === "number" ? payload.expires_in : 3600;
  if (!accessToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new AppError(503, "GOOGLE_CLOUD_TOKEN_INVALID", "Google Cloud returned an invalid access token.");
  }
  return { accessToken, expiresIn };
}

export class GoogleCloudAuthenticator {
  private readonly loadCredentials: () => Promise<GoogleCloudCredentials | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private cachedToken: CachedToken | null = null;

  constructor(options: GoogleCloudAuthOptions = {}) {
    this.loadCredentials = options.loadCredentials ?? loadDefaultCredentials;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
  }

  async getProjectId(): Promise<string> {
    const configuredProject = env.GOOGLE_CLOUD_PROJECT_ID.trim();
    if (configuredProject) return configuredProject;

    const credentials = await this.loadCredentials();
    const credentialProject = asNonEmptyString(credentials?.project_id);
    if (credentialProject) return credentialProject;

    throw new AppError(
      503,
      "GOOGLE_CLOUD_PROJECT_NOT_CONFIGURED",
      "Set GOOGLE_CLOUD_PROJECT_ID or use an Application Default Credentials file that contains project_id.",
    );
  }

  async getAccessToken(): Promise<string> {
    const now = this.now();
    if (this.cachedToken && this.cachedToken.expiresAt > now + 60_000) {
      return this.cachedToken.value;
    }

    const credentials = await this.loadCredentials();
    if (!credentials) {
      throw new AppError(
        503,
        "GOOGLE_CLOUD_AUTH_NOT_CONFIGURED",
        "Configure Google Cloud authentication with gcloud Application Default Credentials or a service-account file in GOOGLE_APPLICATION_CREDENTIALS. GEMINI_API_KEY alone cannot authenticate Nano Banana 3 or Lyria 3.",
      );
    }

    const tokenUri = asNonEmptyString(credentials.token_uri) ?? "https://oauth2.googleapis.com/token";
    const parsedTokenUri = new URL(tokenUri);
    if (parsedTokenUri.protocol !== "https:" || parsedTokenUri.hostname !== "oauth2.googleapis.com") {
      throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_INVALID", "The credential token URI is not an approved Google OAuth endpoint.");
    }

    const form = new URLSearchParams();
    if (credentials.type === "service_account") {
      form.set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer");
      form.set("assertion", createServiceAccountJwtAssertion(credentials, Math.floor(now / 1000)));
    } else if (credentials.type === "authorized_user") {
      const clientId = asNonEmptyString(credentials.client_id);
      const clientSecret = asNonEmptyString(credentials.client_secret);
      const refreshToken = asNonEmptyString(credentials.refresh_token);
      if (!clientId || !clientSecret || !refreshToken) {
        throw new AppError(503, "GOOGLE_CLOUD_CREDENTIALS_INVALID", "User Application Default Credentials must include client_id, client_secret and refresh_token.");
      }
      form.set("grant_type", "refresh_token");
      form.set("client_id", clientId);
      form.set("client_secret", clientSecret);
      form.set("refresh_token", refreshToken);
    } else {
      throw new AppError(
        503,
        "GOOGLE_CLOUD_CREDENTIAL_TYPE_UNSUPPORTED",
        "Use gcloud user Application Default Credentials or a Google service-account JSON file for this integration.",
      );
    }

    let response: Response;
    try {
      response = await this.fetchImpl(tokenUri, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new AppError(503, "GOOGLE_CLOUD_AUTH_UNAVAILABLE", "Google Cloud authentication could not reach the OAuth token service.");
    }

    const token = await readOAuthToken(response);
    this.cachedToken = {
      value: token.accessToken,
      expiresAt: now + token.expiresIn * 1000,
    };
    return token.accessToken;
  }
}

export const googleCloudAuthenticator = new GoogleCloudAuthenticator();
