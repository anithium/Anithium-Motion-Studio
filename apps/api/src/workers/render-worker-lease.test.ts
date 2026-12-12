import assert from "node:assert/strict";
import test from "node:test";
import {
  canRetryRenderWorkerLease,
  getRenderWorkerLeaseCutoff,
  isRenderWorkerLeaseExpired,
  renderAttemptStorageKey,
  RENDER_WORKER_HEARTBEAT_INTERVAL_MS,
  RENDER_WORKER_LEASE_TIMEOUT_MS,
  RENDER_WORKER_MAX_ATTEMPTS,
} from "./render-worker-lease.js";

test("uses a short heartbeat compared with the recovery lease", () => {
  assert.equal(RENDER_WORKER_HEARTBEAT_INTERVAL_MS, 30_000);
  assert.equal(RENDER_WORKER_LEASE_TIMEOUT_MS, 300_000);
  assert.ok(RENDER_WORKER_HEARTBEAT_INTERVAL_MS < RENDER_WORKER_LEASE_TIMEOUT_MS);
});

test("calculates lease cutoff from the current time", () => {
  const now = new Date("2026-12-13T00:10:00.000Z");
  assert.equal(
    getRenderWorkerLeaseCutoff(now).toISOString(),
    "2026-12-13T00:05:00.000Z",
  );
});

test("marks only jobs beyond the lease boundary as expired", () => {
  const now = new Date("2026-12-13T00:10:00.000Z");
  assert.equal(isRenderWorkerLeaseExpired(new Date("2026-12-13T00:04:59.000Z"), now), true);
  assert.equal(isRenderWorkerLeaseExpired(new Date("2026-12-13T00:05:01.000Z"), now), false);
});

test("retries abandoned jobs only until the configured attempt limit", () => {
  assert.equal(RENDER_WORKER_MAX_ATTEMPTS, 3);
  assert.equal(canRetryRenderWorkerLease(0), true);
  assert.equal(canRetryRenderWorkerLease(1), true);
  assert.equal(canRetryRenderWorkerLease(2), true);
  assert.equal(canRetryRenderWorkerLease(3), false);
  assert.equal(canRetryRenderWorkerLease(-1), false);
});

test("isolates render output files by attempt lease", () => {
  assert.equal(
    renderAttemptStorageKey("job-123", "lease-abc"),
    "renders/job-123/lease-abc.mp4",
  );
});
