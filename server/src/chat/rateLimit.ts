export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Sliding-window rate limiter enforcing M5: max 5 messages per 10 seconds per user.
 * Works cleanly in-memory per instance and resets predictably in unit tests.
 */
export class ChatRateLimiter {
  private readonly maxMessages: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(maxMessages = 5, windowMs = 10_000) {
    this.maxMessages = maxMessages;
    this.windowMs = windowMs;
  }

  check(userId: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(userId) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.maxMessages) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - now);
      this.buckets.set(userId, timestamps);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    timestamps.push(now);
    this.buckets.set(userId, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxMessages - timestamps.length),
      retryAfterMs: 0,
    };
  }

  reset(userId?: string) {
    if (userId) {
      this.buckets.delete(userId);
    } else {
      this.buckets.clear();
    }
  }
}

export const chatRateLimiter = new ChatRateLimiter(5, 10_000);
