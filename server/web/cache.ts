const ROW_OVERHEAD = 256;

export interface CacheEntry {
  readonly body: Buffer;
  readonly meta: string;
  readonly expired: boolean;
}

interface StoredRow {
  body: Buffer;
  meta: string;
  bytes: number;
  expiresAt: number;
  usedAt: number;
}

export class WebCache {
  private readonly rows = new Map<string, StoredRow>();
  private totalBytes = 0;

  constructor(
    private readonly maxBytes: number,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): CacheEntry | null {
    const row = this.rows.get(key);
    if (row === undefined) return null;
    const now = this.now();
    row.usedAt = now;
    this.rows.delete(key);
    this.rows.set(key, row);
    return { body: row.body, meta: row.meta, expired: row.expiresAt <= now };
  }

  put(key: string, body: Buffer, meta: string, ttlMs: number): void {
    const bytes = body.length + Buffer.byteLength(meta) + ROW_OVERHEAD;
    if (bytes > this.maxBytes) return;
    const existing = this.rows.get(key);
    if (existing !== undefined) {
      this.totalBytes -= existing.bytes;
      this.rows.delete(key);
    }
    const now = this.now();
    this.rows.set(key, {
      body,
      meta,
      bytes,
      expiresAt: now + ttlMs,
      usedAt: now,
    });
    this.totalBytes += bytes;
    this.evict(bytes);
  }

  renew(key: string, meta: string, ttlMs: number): void {
    const existing = this.rows.get(key);
    if (existing !== undefined) this.put(key, existing.body, meta, ttlMs);
  }

  size(): number {
    return this.totalBytes;
  }

  private evict(newestBytes: number): void {
    if (this.totalBytes <= this.maxBytes) return;
    // Keep the newest entry even when it alone exceeds the usual 80% target.
    const target = Math.max(this.maxBytes * 0.8, newestBytes);
    for (const [key, row] of this.rows.entries()) {
      if (this.totalBytes <= target) break;
      this.rows.delete(key);
      this.totalBytes -= row.bytes;
    }
  }
}
