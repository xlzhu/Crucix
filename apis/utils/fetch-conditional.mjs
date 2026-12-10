// AIHOT conditional request wrapper (Tasks A2).
// Independent from the shared `safeFetch` in fetch.mjs: AIHOT needs fail-fast 429
// (no silent retry), conditional ETag requests, and an ambient budget signal.
// This layer NEVER retries — retry policy belongs to the A3 scheduler, which can
// weigh the remaining budget and许可时间. Do not import or modify safeFetch here.

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_UA = 'aihot-api/2.0.0';

/**
 * Parse a Retry-After header (delta-seconds or HTTP-date) into milliseconds.
 * Returns null when absent or unparseable; caller decides the conservative fallback.
 */
export function parseRetryAfterMs(raw, now = Date.now()) {
  if (raw == null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  // A signed bare number is not a valid HTTP-date; reject it instead of letting
  // Date.parse coerce "-3" into some calendar year.
  if (/^[+-]?\d+$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed - now) : null;
}

function categoryOf(status, { aborted = false, timedOut = false, network = false } = {}) {
  if (network) return 'network-error';
  if (timedOut) return 'timeout';
  if (aborted) return 'aborted';
  if (status === 200) return 'ok';
  if (status === 304) return 'not-modified';
  if (status === 429) return 'rate-limited';
  if (status === 566 || status === 567) return 'edge-blocked';
  if (status >= 500) return 'upstream-error';
  if (status >= 400) return 'client-error';
  return 'unexpected-status';
}

function requestIdFrom(category, headers, body) {
  if (category !== 'edge-blocked') return null;
  const fromHeader = headers.get?.('x-request-id') || headers.get?.('request-id');
  if (fromHeader) return fromHeader;
  try {
    const parsed = JSON.parse(body);
    return parsed?.requestId ?? parsed?.request_id ?? null;
  } catch {
    return null;
  }
}

/**
 * fetchConditional(url, opts) -> { status, headers, body, category, ok, error, retryAfterMs, requestId }
 *
 * - status: HTTP status code, or null on timeout / abort / network error.
 * - headers: the response Headers object (use .get('etag') etc).
 * - body: raw response text; empty string on 304. JSON parsing is the caller's job.
 * - category: ok | not-modified | rate-limited | client-error | upstream-error
 *             | edge-blocked | timeout | aborted | network-error | unexpected-status.
 * - ok: true for 200 and 304 only (a 304 with empty body is NOT a failure).
 *
 * opts: { timeoutMs = 3000, signal = null, etag = null, actor = null, headers = {} }
 *   - signal: caller-supplied AbortSignal (budget cancellation); merged with the
 *     internal timeout controller. Does not use abort(reason) — a plain abort keeps
 *     the error path deterministic for callers.
 *   - etag: sent verbatim as If-None-Match.
 *   - actor: optional uuid appended as `aihot-actor/<uuid>` to the UA (dedup only).
 */
export async function fetchConditional(url, opts = {}) {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal = null,
    etag = null,
    actor = null,
    headers: extraHeaders = {},
  } = opts;

  const controller = new AbortController();
  let timedOut = false;
  let aborted = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const onAbort = () => { aborted = true; controller.abort(); };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  const ua = actor ? `${DEFAULT_UA} aihot-actor/${actor}` : DEFAULT_UA;
  const headers = {
    'User-Agent': ua,
    // Undici negotiates gzip and transparently decompresses res.text(). Keeping the
    // explicit header documents the wire contract; a test proves decompression holds.
    'Accept-Encoding': 'gzip, deflate',
    ...extraHeaders,
  };
  if (etag) headers['If-None-Match'] = etag;

  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    const body = await res.text();
    const category = categoryOf(res.status, { aborted, timedOut });
    return {
      status: res.status,
      headers: res.headers,
      body,
      category,
      ok: category === 'ok' || category === 'not-modified',
      error: null,
      retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
      requestId: requestIdFrom(category, res.headers, body),
    };
  } catch (e) {
    // Abort/timeout take precedence over a generic network error: an aborted socket
    // also surfaces as "fetch failed", but the scheduler treats budget cancellation
    // and per-request timeout differently from a transport failure.
    const category = categoryOf(null, { aborted, timedOut, network: !aborted && !timedOut });
    const cause = e?.cause?.code || e?.cause?.message;
    return {
      status: null,
      headers: new Headers(),
      body: '',
      category,
      ok: false,
      error: cause && !String(e?.message || '').includes(cause)
        ? `${e.message} (${cause})`
        : (e?.message || 'network error'),
      retryAfterMs: null,
      requestId: null,
    };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
