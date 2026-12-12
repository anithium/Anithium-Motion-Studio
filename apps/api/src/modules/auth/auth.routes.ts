import { Router } from "express";
import {
  getWorkspaceSession,
  loginWorkspace,
  logoutWorkspace,
  workspaceLoginRateLimit,
} from "./auth.controller.js";

export const authRouter: Router = Router();

authRouter.get("/session", getWorkspaceSession);
authRouter.post("/login", workspaceLoginRateLimit, loginWorkspace);
authRouter.post("/logout", logoutWorkspace);
