import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const WORKSPACE_SESSION_COOKIE = "ams_session";
export type AuthCookieSameSite = "strict" | "lax" | "none";

export function verifyWorkspacePassword(candidate: string, expected: string): boolean {
  const candidateDigest = createHash("sha256").update(candidate, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

export function hashWorkspaceSessionToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token, "utf8").digest("hex");
}

export function readCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function buildWorkspaceSessionCookie(
  token: string,
  maxAgeSeconds: number,
  sameSite: AuthCookieSameSite,
  secure: boolean,
): string {
  const parts = [
    WORKSPACE_SESSION_COOKIE + "=" + encodeURIComponent(token),
    "Path=/",
    "HttpOnly",
    "SameSite=" + sameSite[0]!.toUpperCase() + sameSite.slice(1),
    "Max-Age=" + Math.max(0, Math.floor(maxAgeSeconds)),
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearedWorkspaceSessionCookie(
  sameSite: AuthCookieSameSite,
  secure: boolean,
): string {
  return [
    WORKSPACE_SESSION_COOKIE + "=",
    "Path=/",
    "HttpOnly",
    "SameSite=" + sameSite[0]!.toUpperCase() + sameSite.slice(1),
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}
