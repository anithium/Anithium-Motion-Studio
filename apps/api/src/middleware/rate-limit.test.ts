import assert from "node:assert/strict";
import test from "node:test";
import { FixedWindowRateLimiter } from "./rate-limit.js";

test("allows the configured number of requests and rejects the next one", () => {
  const limiter = new FixedWindowRateLimiter(2, 60_000);
  assert.deepEqual(limiter.consume("operator", 1_000), {
    allowed: true, limit: 2, remaining: 1, retryAfterSeconds: 0,
  });
  assert.deepEqual(limiter.consume("operator", 2_000), {
    allowed: true, limit: 2, remaining: 0, retryAfterSeconds: 0,
  });
  assert.deepEqual(limiter.consume("operator", 3_000), {
    allowed: false, limit: 2, remaining: 0, retryAfterSeconds: 58,
  });
});

test("uses separate windows for different client keys", () => {
  const limiter = new FixedWindowRateLimiter(1, 30_000);
  assert.equal(limiter.consume("client-a", 1_000).allowed, true);
  assert.equal(limiter.consume("client-a", 2_000).allowed, false);
  assert.equal(limiter.consume("client-b", 2_000).allowed, true);
});

test("resets a bucket when its fixed window expires", () => {
  const limiter = new FixedWindowRateLimiter(1, 10_000);
  assert.equal(limiter.consume("operator", 1_000).allowed, true);
  assert.equal(limiter.consume("operator", 10_999).allowed, false);
  assert.equal(limiter.consume("operator", 11_000).allowed, true);
});

test("bounds memory by pruning expired keys and evicting the oldest key", () => {
  const limiter = new FixedWindowRateLimiter(2, 100, 2);
  limiter.consume("a", 1);
  limiter.consume("b", 1);
  limiter.consume("c", 2);
  assert.equal(limiter.trackedKeyCount, 2);
  assert.equal(limiter.consume("a", 3).allowed, true);
});

test("validates rate-limit configuration", () => {
  assert.throws(() => new FixedWindowRateLimiter(0, 100));
  assert.throws(() => new FixedWindowRateLimiter(1, 0));
});
