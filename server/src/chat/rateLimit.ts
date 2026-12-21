import { Redis } from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

// Atomic Redis sliding-window script: prunes timestamps outside the window,
// checks count, and records the new hit only when allowed.
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local maxCount = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)

if count >= maxCount then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryAfter = 100
  if #oldest >= 2 then
    retryAfter = math.max(100, math.floor(tonumber(oldest[2]) + window - now))
  end
  return {0, 0, retryAfter}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, math.max(0, maxCount - count - 1), 0}
`;

/**
 * Sliding-window rate limiter enforcing M5: max 5 messages per 10 seconds per user.
 * Uses an atomic Redis Lua script across multi-instance deployments (G1),
 * and seamlessly falls back to an in-memory Map when Redis is not configured.
 */
export class ChatRateLimiter {
  private readonly maxMessages: number;
  private readonly windowMs: number;
  private readonly keyPrefix: string;
  private readonly buckets = new Map<string, number[]>();
  private redis: Redis | null = null;

  constructor(maxMessages = 5, windowMs = 10_000, keyPrefix = 'krikbuzz:rl:chat:') {
    this.maxMessages = maxMessages;
    this.windowMs = windowMs;
    this.keyPrefix = keyPrefix;
  }

  attachRedis(redisUrl: string) {
    if (!redisUrl) return;
    try {
      const client = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
      client.on('error', () => {
        // Fallback to in-memory limiter if Redis blips
      });
      void client.connect().then(() => {
        this.redis = client;
      }).catch(() => {
        this.redis = null;
      });
    } catch {
      this.redis = null;
    }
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

  async checkAsync(userId: string, now = Date.now()): Promise<RateLimitResult> {
    if (!this.redis || this.redis.status !== 'ready') {
      return this.check(userId, now);
    }

    try {
      const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
      const res = (await this.redis.eval(
        SLIDING_WINDOW_LUA,
        1,
        `${this.keyPrefix}${userId}`,
        now,
        this.windowMs,
        this.maxMessages,
        member
      )) as [number, number, number];
      return {
        allowed: res[0] === 1,
        remaining: Number(res[1] ?? 0),
        retryAfterMs: Number(res[2] ?? 0),
      };
    } catch {
      return this.check(userId, now);
    }
  }

  reset(userId?: string) {
    if (userId) {
      this.buckets.delete(userId);
    } else {
      this.buckets.clear();
    }
  }

  async close() {
    if (this.redis) {
      await this.redis.quit().catch(() => {});
      this.redis = null;
    }
  }
}

export const chatRateLimiter = new ChatRateLimiter(5, 10_000, 'krikbuzz:rl:chat:');
export const authRateLimiter = new ChatRateLimiter(30, 60_000, 'krikbuzz:rl:auth:');
