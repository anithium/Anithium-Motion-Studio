export const RENDER_WORKER_LEASE_TIMEOUT_MS = 5 * 60 * 1000;
export const RENDER_WORKER_HEARTBEAT_INTERVAL_MS = 30 * 1000;
export const RENDER_WORKER_MAX_ATTEMPTS = 3;

export function getRenderWorkerLeaseCutoff(
  now = new Date(),
  leaseTimeoutMs = RENDER_WORKER_LEASE_TIMEOUT_MS,
): Date {
  return new Date(now.getTime() - leaseTimeoutMs);
}

export function isRenderWorkerLeaseExpired(
  updatedAt: Date,
  now = new Date(),
  leaseTimeoutMs = RENDER_WORKER_LEASE_TIMEOUT_MS,
): boolean {
  return updatedAt.getTime() <= getRenderWorkerLeaseCutoff(now, leaseTimeoutMs).getTime();
}

export function canRetryRenderWorkerLease(
  attemptCount: number,
  maxAttempts = RENDER_WORKER_MAX_ATTEMPTS,
): boolean {
  return Number.isInteger(attemptCount) && attemptCount >= 0 && attemptCount < maxAttempts;
}

export function renderAttemptStorageKey(jobId: string, leaseId: string): string {
  return `renders/${jobId}/${leaseId}.mp4`;
}
