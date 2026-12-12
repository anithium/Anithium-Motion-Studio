import { randomBytes } from "node:crypto";
import { env } from "../../config/env.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import { hashWorkspaceSessionToken, verifyWorkspacePassword } from "./auth-security.js";

export function isWorkspaceAuthenticationEnabled(): boolean {
  return env.WORKSPACE_PASSWORD.length > 0;
}

export function isWorkspacePasswordValid(candidate: string): boolean {
  return isWorkspaceAuthenticationEnabled() &&
    verifyWorkspacePassword(candidate, env.WORKSPACE_PASSWORD);
}

export async function createWorkspaceSession(): Promise<{ token: string; expiresAt: Date }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.AUTH_SESSION_DAYS * 24 * 60 * 60 * 1000);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashWorkspaceSessionToken(token, env.AUTH_SECRET);

  await prisma.workspaceSession.deleteMany({ where: { expiresAt: { lte: now } } });
  await prisma.workspaceSession.create({
    data: { tokenHash, expiresAt, lastSeenAt: now },
  });

  return { token, expiresAt };
}

export async function findWorkspaceSession(token: string) {
  const tokenHash = hashWorkspaceSessionToken(token, env.AUTH_SECRET);
  const now = new Date();
  const session = await prisma.workspaceSession.findFirst({
    where: { tokenHash, expiresAt: { gt: now } },
    select: { id: true, expiresAt: true, lastSeenAt: true },
  });

  if (session && session.lastSeenAt.getTime() < now.getTime() - 5 * 60 * 1000) {
    await prisma.workspaceSession.updateMany({
      where: { id: session.id, lastSeenAt: { lt: new Date(now.getTime() - 5 * 60 * 1000) } },
      data: { lastSeenAt: now },
    });
  }

  return session;
}

export async function revokeWorkspaceSession(token: string): Promise<void> {
  const tokenHash = hashWorkspaceSessionToken(token, env.AUTH_SECRET);
  await prisma.workspaceSession.deleteMany({ where: { tokenHash } });
}
