import { createHash, timingSafeEqual } from 'node:crypto';
import type { BackendConfig } from './config.ts';

export class InstanceSecurity {
  private readonly config: BackendConfig;
  private readonly now: () => number;
  private readonly tokenDigest: Buffer;
  private readonly counters = new Map<string, { startedAt: number; count: number }>();

  constructor(config: BackendConfig, now: () => number = Date.now) {
    this.config = config;
    this.now = now;
    this.tokenDigest = createHash('sha256').update(config.instanceToken).digest();
  }

  accepts(authorization: string | undefined): boolean {
    if (!authorization?.startsWith('Bearer ')) return false;
    const token = authorization.slice(7);
    const digest = createHash('sha256').update(token).digest();
    return timingSafeEqual(this.tokenDigest, digest);
  }

  takeRequest(token: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = this.now();
    const key = createHash('sha256').update(token).digest('hex');
    const current = this.counters.get(key);
    if (!current || now - current.startedAt >= this.config.rateLimitWindowMs) {
      this.counters.set(key, { startedAt: now, count: 1 });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (current.count >= this.config.rateLimitMax) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((this.config.rateLimitWindowMs - (now - current.startedAt)) / 1000)),
      };
    }
    current.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
