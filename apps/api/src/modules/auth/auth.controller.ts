import type { RequestHandler } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import {
  buildClearedWorkspaceSessionCookie,
  buildWorkspaceSessionCookie,
  readCookieValue,
  WORKSPACE_SESSION_COOKIE,
} from "./auth-security.js";
import {
  createWorkspaceSession,
  findWorkspaceSession,
  isWorkspaceAuthenticationEnabled,
  isWorkspacePasswordValid,
  revokeWorkspaceSession,
} from "./auth.service.js";

const loginInputSchema = z.object({ password: z.string().min(1).max(1024) });
const loginWindows = new Map<string, { count: number; resetAt: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

export const workspaceLoginRateLimit: RequestHandler = (request, response, next) => {
  if (!isWorkspaceAuthenticationEnabled()) {
    next();
    return;
  }

  const now = Date.now();
  const key = request.ip || request.socket.remoteAddress || "unknown";
  let window = loginWindows.get(key);
  if (!window || window.resetAt <= now) window = { count: 0, resetAt: now + LOGIN_WINDOW_MS };

  if (window.count >= LOGIN_MAX_ATTEMPTS) {
    response.setHeader("Retry-After", String(Math.max(1, Math.ceil((window.resetAt - now) / 1000))));
    response.status(429).json({
      error: { code: "LOGIN_RATE_LIMITED", message: "Too many sign-in attempts. Wait before trying again." },
    });
    return;
  }

  window.count += 1;
  loginWindows.set(key, window);
  if (loginWindows.size > 10_000) {
    for (const [entryKey, entry] of loginWindows) {
      if (entry.resetAt <= now) loginWindows.delete(entryKey);
    }
  }
  next();
};

function cookieSecure(): boolean {
  return env.NODE_ENV === "production" || env.AUTH_COOKIE_SAME_SITE === "none";
}

function expiredCookie(): string {
  return buildClearedWorkspaceSessionCookie(env.AUTH_COOKIE_SAME_SITE, cookieSecure());
}

export const loginWorkspace: RequestHandler = async (request, response) => {
  if (!isWorkspaceAuthenticationEnabled()) {
    response.status(200).json({ data: { authenticated: true, enabled: false } });
    return;
  }

  const input = loginInputSchema.parse(request.body);
  if (!isWorkspacePasswordValid(input.password)) {
    throw new AppError(401, "INVALID_WORKSPACE_CREDENTIALS", "The workspace password is incorrect.");
  }

  const session = await createWorkspaceSession();
  const maxAgeSeconds = Math.floor((session.expiresAt.getTime() - Date.now()) / 1000);
  response.setHeader(
    "Set-Cookie",
    buildWorkspaceSessionCookie(session.token, maxAgeSeconds, env.AUTH_COOKIE_SAME_SITE, cookieSecure()),
  );
  response.status(200).json({
    data: { authenticated: true, enabled: true, expiresAt: session.expiresAt.toISOString() },
  });
};

export const getWorkspaceSession: RequestHandler = async (request, response) => {
  if (!isWorkspaceAuthenticationEnabled()) {
    response.status(200).json({ data: { authenticated: true, enabled: false } });
    return;
  }

  const token = readCookieValue(request.headers.cookie, WORKSPACE_SESSION_COOKIE);
  if (!token) {
    response.setHeader("Set-Cookie", expiredCookie());
    response.status(401).json({ error: { code: "WORKSPACE_AUTH_REQUIRED", message: "Sign in to access the workspace." } });
    return;
  }

  const session = await findWorkspaceSession(token);
  if (!session) {
    response.setHeader("Set-Cookie", expiredCookie());
    response.status(401).json({ error: { code: "WORKSPACE_SESSION_EXPIRED", message: "Your workspace session has expired." } });
    return;
  }

  response.status(200).json({
    data: { authenticated: true, enabled: true, expiresAt: session.expiresAt.toISOString() },
  });
};

export const logoutWorkspace: RequestHandler = async (request, response) => {
  const token = readCookieValue(request.headers.cookie, WORKSPACE_SESSION_COOKIE);
  if (token) await revokeWorkspaceSession(token);
  response.setHeader("Set-Cookie", expiredCookie());
  response.status(200).json({ data: { authenticated: false } });
};
