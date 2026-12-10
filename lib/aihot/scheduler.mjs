// AIHOT request scheduler (Tasks A3-1, Plan §4.4/§4.5/§4.6).
// Owns the in-memory per-key cache. Nothing here writes to disk or runs/.
// Designed for deterministic tests: `now` and `request` are injectable.

import { parseRetryAfterMs } from '../../apis/utils/fetch-conditional.mjs';

const DEFAULTS = {
  minIntervalMs: 60_000,        // 条款：资讯与热点最快 1 分钟一次
  cacheMaxAgeMs: 60_000,        // Cache-Control max-age（按端点动态解析，缺失时默认 60s）
  maxStaleMs: 180 * 60_000,     // D9：陈旧上限 180 分钟
  retryMinRemainingMs: 1500,    // 剩余预算低于此值放弃重试
  requestTimeoutMs: 3000,       // 单请求超时（透传给 fetchConditional）
  actor: null,                  // 可选去重标识（透传给 fetchConditional）
};

export function parseCacheControlMaxAgeMs(raw) {
  if (raw == null) return null;
  const m = /(?:^|,)\s*max-age\s*=\s*(\d+)\b/i.exec(String(raw));
  if (!m) return null;
  const sec = Number(m[1]);
  return Number.isFinite(sec) ? sec * 1000 : null;
}

function normalizeUrl(url) {
  const u = new URL(url);
  const query = [...u.searchParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${u.origin}${u.pathname}${query ? '?' + query : ''}`;
}

/**
 * createAihotScheduler({ request, fetch, now, config })
 *   request(url, { signal, etag }) -> Promise<{status, headers, body, category, ok, retryAfterMs, ...}>
 *     Defaults to fetchConditional with the A2 wrapper.
 *   now() -> ms (injectable clock).
 *   config: { minIntervalMs, cacheMaxAgeMs, maxStaleMs, retryMinRemainingMs }.
 */
export function createAihotScheduler(opts = {}) {
  const now = opts.now || (() => Date.now());
  const config = { ...DEFAULTS, ...(opts.config || {}) };
  const cache = new Map(); // key -> record

  const request = opts.request || (async (url, callOpts) => {
    const { fetchConditional } = await import('../../apis/utils/fetch-conditional.mjs');
    return fetchConditional(url, callOpts);
  });

  function recordFor(key) {
    let rec = cache.get(key);
    if (!rec) {
      rec = {
        key, etag: null, body: null, lastVerifiedAt: null, contentChangedAt: null,
        nextAllowedAt: 0, inflight: null, lastStatus: null, lastHttpStatus: null, lastError: null,
        retryAfterMs: null,
      };
      cache.set(key, rec);
    }
    return rec;
  }

  function snapshot(rec) {
    return {
      key: rec.key,
      etag: rec.etag,
      body: rec.body,
      lastVerifiedAt: rec.lastVerifiedAt,
      contentChangedAt: rec.contentChangedAt,
      expiresAt: rec.lastVerifiedAt == null ? null : rec.lastVerifiedAt + config.maxStaleMs,
      lastStatus: rec.lastStatus,
      lastError: rec.lastError,
      retryAfterMs: rec.retryAfterMs,
      stale: rec.lastVerifiedAt != null && now() >= rec.lastVerifiedAt + config.maxStaleMs,
    };
  }

  function nextAllowedDelay(rec, result) {
    const retryAfter = result?.retryAfterMs ?? null;
    const rawCc = result?.headers?.get ? result.headers.get('cache-control') : null;
    const headerMaxAge = parseCacheControlMaxAgeMs(rawCc);
    const cacheMaxAge = headerMaxAge ?? (config.cacheMaxAgeMs || 0);
    return Math.max(config.minIntervalMs, retryAfter || 0, cacheMaxAge);
  }

  // One actual network attempt. Does NOT retry; updates cache from 200/304.
  async function attempt(rec, url, budget) {
    const res = await request(url, {
      signal: budget?.signal ?? null,
      etag: rec.etag,
      timeoutMs: config.requestTimeoutMs,
      actor: config.actor,
    });
    const t = now();
    rec.lastStatus = res.category ?? `http-${res.status}`;
    rec.lastHttpStatus = res.status ?? null;
    rec.retryAfterMs = res.retryAfterMs ?? null;

    if (res.status === 200) {
      let contentsChanged = true;
      if (rec.body != null && typeof res.body === 'string') {
        contentsChanged = res.body !== rec.body;
      }
      rec.body = typeof res.body === 'string' ? res.body : JSON.stringify(res.body ?? null);
      if (res.headers?.get) {
        const etag = res.headers.get('etag');
        if (etag) rec.etag = etag;
      }
      rec.lastVerifiedAt = t;
      if (contentsChanged) rec.contentChangedAt = t;
      rec.lastError = null;
      rec.nextAllowedAt = t + nextAllowedDelay(rec, res);
      return { ...res, cached: false, changed: contentsChanged };
    }

    if (res.status === 304) {
      // 304 only reuses the SAME cache key's body; refresh verification time.
      const hasCachedBody = rec.body != null;
      rec.lastVerifiedAt = t; // 304顺延 expiresAt
      rec.nextAllowedAt = t + nextAllowedDelay(rec, res);
      if (!hasCachedBody) {
        rec.lastStatus = 'no-cache';
        return { ...res, category: 'no-cache', cached: false, noCache: true };
      }
      rec.lastError = null;
      return { ...res, cached: true, changed: false };
    }

    // Failure: 429 / 5xx / timeout / aborted / network / invalid.
    // Retry-After pushes nextAllowedAt but we never retry inside this call.
    rec.nextAllowedAt = t + nextAllowedDelay(rec, res);
    rec.lastError = res.error || res.category || `http-${res.status}`;
    return { ...res, cached: false };
  }

  /**
   * request(url, { budget }) — main entry.
   * Budget: { signal, remaining: () => ms, spent: () => ms } (optional).
   * Returns the last attempt result (with cache fields) or {status:'throttled', cached}.
   */
  async function requestKey(url, callOpts = {}) {
    const key = normalizeUrl(url);
    const rec = recordFor(key);
    const t = now();

    // Same-key coalescing: return the identical in-flight promise.
    if (rec.inflight) return rec.inflight;

    // 未到许可时间：立即返回，不 sleep、不发请求。
    if (t < rec.nextAllowedAt) {
      return {
        status: 'throttled',
        category: 'throttled',
        ok: false,
        cached: true,
        retryAfterMs: rec.retryAfterMs,
        waitMs: rec.nextAllowedAt - t,
        snapshot: snapshot(rec),
      };
    }

    const budget = callOpts.budget;
    const p = (async () => {
      // R7-03: a retry is simply the next call whose 许可时间 has elapsed. It is
      // at most one attempt per call, and only when the remaining budget can cover
      // a full try. If the previous attempt failed and budget is now too low, we
      // do NOT fire a doomed request — return the last cached failure state instead.
      // There is deliberately no tight in-round retry: reaching here already means
      // now >= nextAllowedAt (checked above), so 60s cannot elapse inside one call.
      const wasFailure = rec.lastStatus != null && !['ok', 'not-modified'].includes(rec.lastStatus);
      if (wasFailure && budget?.remaining && budget.remaining() < config.retryMinRemainingMs) {
        return {
          status: rec.lastHttpStatus,
          category: rec.lastStatus,
          ok: false,
          cached: true,
          error: rec.lastError,
          budgetExhausted: true,
          snapshot: snapshot(rec),
        };
      }
      const result = await attempt(rec, url, budget);
      return { ...result, snapshot: snapshot(rec) };
    })();

    rec.inflight = p;
    try {
      return await p;
    } finally {
      if (rec.inflight === p) rec.inflight = null;
    }
  }

  return {
    request: requestKey,
    snapshot,
    normalizeUrl,
    // getRecord(url) -> snapshot by cache key (the common external/test entry).
    getRecord: url => snapshot(recordFor(normalizeUrl(url))),
    get maxStaleMs() { return config.maxStaleMs; },
    _cache: cache, // for tests only
  };
}

export { normalizeUrl, parseRetryAfterMs };
