import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { AppError } from "../errors/app-error.js";
import {
  buildClearedWorkspaceSessionCookie,
  readCookieValue,
  WORKSPACE_SESSION_COOKIE,
} from "../modules/auth/auth-security.js";
import {
  findWorkspaceSession,
  isWorkspaceAuthenticationEnabled,
} from "../modules/auth/auth.service.js";

export const requireWorkspaceSession: RequestHandler = async (request, response, next) => {
  if (!isWorkspaceAuthenticationEnabled()) {
    next();
    return;
  }

  const token = readCookieValue(request.headers.cookie, WORKSPACE_SESSION_COOKIE);
  if (!token) {
    next(new AppError(401, "WORKSPACE_AUTH_REQUIRED", "Sign in to access the Motion Studio workspace."));
    return;
  }

  const session = await findWorkspaceSession(token);
  if (!session) {
    response.setHeader(
      "Set-Cookie",
      buildClearedWorkspaceSessionCookie(
        env.AUTH_COOKIE_SAME_SITE,
        env.NODE_ENV === "production" || env.AUTH_COOKIE_SAME_SITE === "none",
      ),
    );
    next(new AppError(401, "WORKSPACE_SESSION_EXPIRED", "Your workspace session has expired. Please sign in again."));
    return;
  }

  next();
};
