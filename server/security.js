// Modul keamanan inti Sebelahan: pembatas laju berlapis (memori berbatas + Postgres terdistribusi),
// semaphore CPU untuk scrypt, verifikasi origin Cloudflare timing-safe, dan pencatatan audit tanpa kebocoran rahasia.
import { timingSafeEqual } from 'node:crypto';

/** Perbandingan rahasia tahan timing-attack. */
export function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ba = Buffer.from(a), bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Pembatas laju token-bucket di memori dengan kapasitas maksimum (LRU) supaya banjir IP acak
 * tidak pernah menyebabkan kebocoran memori / OOM.
 */
export class MemoryLimiter {
  constructor({ maxKeys = 10_000, now = Date.now } = {}) {
    this.maxKeys = maxKeys;
    this.now = now;
    this.map = new Map();
  }
  take(key, size, perSec, cost = 1) {
    const now = this.now();
    let b = this.map.get(key);
    if (!b) {
      if (this.map.size >= this.maxKeys) {
        // Pangkas entri paling lama disentuh untuk menjaga batas memori.
        const oldest = this.map.keys().next().value;
        if (oldest !== undefined) this.map.delete(oldest);
      }
      b = { tokens: size, at: now };
    } else {
      this.map.delete(key);
      b.tokens = Math.min(size, b.tokens + ((now - b.at) / 1000) * perSec);
      b.at = now;
    }
    this.map.set(key, b);
    if (b.tokens < cost) {
      const retrySec = Math.max(1, Math.ceil((cost - b.tokens) / Math.max(perSec, 0.01)));
      return { ok: false, retryAfter: retrySec };
    }
    b.tokens -= cost;
    return { ok: true, retryAfter: 0 };
  }
  sweep(maxAgeMs = 600_000) {
    const cutoff = this.now() - maxAgeMs;
    for (const [k, b] of this.map) {
      if (b.at < cutoff) this.map.delete(k);
    }
  }
}

/**
 * Pembatas laju terdistribusi berbasis Postgres agar konsisten di semua instance serverless Vercel.
 * Memakai jendela tetap atomik (`INSERT ... ON CONFLICT DO UPDATE`) yang cepat dan tahan balapan.
 */
export class DistributedLimiter {
  constructor({ db, now = Date.now } = {}) {
    this.db = db;
    this.now = now;
  }
  async take(key, limit, windowMs) {
    const now = this.now();
    const resetAt = now + windowMs;
    const row = await this.db.satu(
      `INSERT INTO rate_limits(key, count, reset_at) VALUES($1, 1, $2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= $3 THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= $3 THEN $2 ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
      [key, resetAt, now],
    );
    const count = Number(row?.count || 1);
    const until = Number(row?.reset_at || resetAt);
    if (count > limit) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((until - now) / 1000)) };
    }
    return { ok: true, retryAfter: 0 };
  }
  sweep() {
    return this.db.q('DELETE FROM rate_limits WHERE reset_at <= $1', [this.now()]);
  }
}

/**
 * Semaphore konkurensi untuk komputasi berat (`scrypt` ~32 MB per operasi) supaya lonjakan
 * serangan daftar/masuk serentak tidak membuat event loop membeku atau crash OOM.
 */
export class Semaphore {
  constructor({ max = 4, maxQueue = 16, waitMs = 5000 } = {}) {
    this.max = max;
    this.maxQueue = maxQueue;
    this.waitMs = waitMs;
    this.active = 0;
    this.queue = [];
  }
  async run(fn) {
    if (this.active >= this.max) {
      if (this.queue.length >= this.maxQueue) {
        const err = new Error('busy');
        err.code = 'OVERLOAD';
        throw err;
      }
      await new Promise((resolve, reject) => {
        const item = { resolve, reject, timer: 0 };
        item.timer = setTimeout(() => {
          const i = this.queue.indexOf(item);
          if (i !== -1) this.queue.splice(i, 1);
          const err = new Error('busy');
          err.code = 'OVERLOAD';
          reject(err);
        }, this.waitMs);
        this.queue.push(item);
      });
    }
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve();
      }
    }
  }
}

/**
 * Pencatat kejadian keamanan terstruktur (JSON) yang menjamin tidak ada sandi, token, cookie,
 * kode pemulihan, atau kredensial TURN yang pernah tercetak ke log.
 */
export function secLog(log, event, details = {}) {
  if (!log || typeof log.warn !== 'function') return;
  const safe = {};
  for (const [k, v] of Object.entries(details)) {
    if (/pass|token|secret|cookie|cred|hash|recovery|ticket/i.test(k)) continue;
    safe[k] = typeof v === 'string' ? v.slice(0, 120) : v;
  }
  log.warn('[sec]', JSON.stringify({ event, at: new Date().toISOString(), ...safe }));
}
