import type { RequestHandler } from "express";

type RateLimitBucket = {
  count: number;
  resetAt: number;
};

export type RateLimitDecision = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
};

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(
    readonly maxRequests: number,
    readonly windowMs: number,
    readonly maxTrackedKeys = 10_000,
  ) {
    if (!Number.isInteger(maxRequests) || maxRequests < 1) {
      throw new Error("maxRequests must be a positive integer.");
    }
    if (!Number.isInteger(windowMs) || windowMs < 1) {
      throw new Error("windowMs must be a positive integer.");
    }
    if (!Number.isInteger(maxTrackedKeys) || maxTrackedKeys < 1) {
      throw new Error("maxTrackedKeys must be a positive integer.");
    }
  }

  consume(key: string, now = Date.now()): RateLimitDecision {
    const bucketKey = key.trim().slice(0, 256) || "unknown";
    let bucket = this.buckets.get(bucketKey);

    if (!bucket || bucket.resetAt <= now) {
      this.makeRoom(now);
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(bucketKey, bucket);
    }

    if (bucket.count >= this.maxRequests) {
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - bucket.count),
      retryAfterSeconds: 0,
    };
  }

  get trackedKeyCount(): number {
    return this.buckets.size;
  }

  private makeRoom(now: number): void {
    if (this.buckets.size < this.maxTrackedKeys) return;

    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }

    while (this.buckets.size >= this.maxTrackedKeys) {
      const oldestKey = this.buckets.keys().next().value as string | undefined;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }
}

export function createFixedWindowRateLimitMiddleware(
  limiter: FixedWindowRateLimiter,
  errorCode: string,
  message: string,
): RequestHandler {
  return (request, response, next) => {
    const key = request.ip || request.socket.remoteAddress || "unknown";
    const decision = limiter.consume(key);

    response.setHeader("X-RateLimit-Limit", String(decision.limit));
    response.setHeader("X-RateLimit-Remaining", String(decision.remaining));

    if (!decision.allowed) {
      response.setHeader("Retry-After", String(decision.retryAfterSeconds));
      response.status(429).json({ error: { code: errorCode, message } });
      return;
    }

    next();
  };
}
