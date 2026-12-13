/**
 * Room password protection (F168) and per-connection rate limiting (F169)
 * for the PrismVue PartyKit collaboration server.
 */

export interface PasswordRecord {
  salt: string;
  hash: string;
  updatedAt: number;
}

/**
 * Deterministic keyed hash (dual 32-bit mixing lanes) safe in both
 * Cloudflare Workers / PartyKit edge runtimes and Node.js without async crypto.
 */
function hashWithSalt(password: string, salt: string): string {
  const input = `${salt}::${password}::${password.length}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;

  for (let round = 0; round < 4; round++) {
    for (let i = 0; i < input.length; i++) {
      const c = input.charCodeAt(i) ^ (round * 17);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + ((i + 1) * 31);
      h2 = Math.imul(h2, 0x85ebca6b);
      h3 ^= (h1 >>> 16) ^ c;
      h3 = Math.imul(h3, 0xc2b2ae35);
    }
  }

  return [
    (h1 >>> 0).toString(16).padStart(8, '0'),
    (h2 >>> 0).toString(16).padStart(8, '0'),
    (h3 >>> 0).toString(16).padStart(8, '0'),
  ].join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** F168: Hash a room password with an explicit or random salt. */
export function hashRoomPassword(password: string, salt?: string): PasswordRecord {
  const effectiveSalt =
    salt ?? `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return {
    salt: effectiveSalt,
    hash: hashWithSalt(password, effectiveSalt),
    updatedAt: Date.now(),
  };
}

/** F168: Verify a plaintext password against a stored PasswordRecord. */
export function verifyRoomPassword(password: string, record: PasswordRecord): boolean {
  const candidate = hashWithSalt(password, record.salt);
  return timingSafeEqual(candidate, record.hash);
}

/**
 * F168: Manages optional per-room password hashes.
 */
export class RoomPasswordManager {
  private readonly records: Map<string, PasswordRecord> = new Map();

  setPassword(roomId: string, password: string | null): void {
    if (!password) {
      this.records.delete(roomId);
      return;
    }
    this.records.set(roomId, hashRoomPassword(password));
  }

  hasPassword(roomId: string): boolean {
    return this.records.has(roomId);
  }

  verify(roomId: string, providedPassword: string | null | undefined): boolean {
    const record = this.records.get(roomId);
    if (!record) return true;
    if (!providedPassword) return false;
    return verifyRoomPassword(providedPassword, record);
  }

  clearPassword(roomId: string): void {
    this.records.delete(roomId);
  }
}

// ---------------------------------------------------------------------------
// F169: Per-connection Sliding-Window Rate Limiter
// ---------------------------------------------------------------------------

export interface RateLimiterOptions {
  /** Maximum messages allowed per window (default: 60). */
  maxMessages?: number;
  /** Sliding window duration in ms (default: 10_000). */
  windowMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * F169: Sliding-window rate limiter tracked per connection ID.
 */
export class RateLimiter {
  private readonly maxMessages: number;
  private readonly windowMs: number;
  private readonly buckets: Map<string, number[]> = new Map();

  constructor(options?: RateLimiterOptions) {
    this.maxMessages = Math.max(1, options?.maxMessages ?? 60);
    this.windowMs = Math.max(100, options?.windowMs ?? 10_000);
  }

  check(connectionId: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(connectionId) ?? [];
    const active = timestamps.filter((t) => t > cutoff);

    if (active.length >= this.maxMessages) {
      this.buckets.set(connectionId, active);
      const oldest = active[0] ?? now;
      const retryAfterMs = Math.max(1, oldest + this.windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
      };
    }

    active.push(now);
    this.buckets.set(connectionId, active);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxMessages - active.length),
      retryAfterMs: 0,
    };
  }

  getRemaining(connectionId: string, now = Date.now()): number {
    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(connectionId) ?? [];
    const activeCount = timestamps.filter((t) => t > cutoff).length;
    return Math.max(0, this.maxMessages - activeCount);
  }

  reset(connectionId: string): void {
    this.buckets.delete(connectionId);
  }

  clear(): void {
    this.buckets.clear();
  }
}
