// AIHOT collection & contract mapping (Tasks A3-2, Plan §2.3/§4.7).
// Calls only the two approved endpoints. Field mapping follows Plan §2.3 exactly;
// unknown fields are ignored; missing optional fields degrade to null; a missing
// schemaVersion or non-array payload is invalid-response (never "0 items success").

import { createAihotScheduler } from './scheduler.mjs';
import { classifyAihotUrl } from './url.mjs';

const ENDPOINTS = {
  items: 'https://aihot.news/api/v1/items?mode=selected&window=24h&limit=10',
  hot: 'https://aihot.news/api/v1/hot-topics',
};

function str(v) { return v == null ? null : String(v); }
function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : (v == null ? null : null); }
function firstTruthy(v) { return v == null || v === '' ? null : v; }

/** Map one raw item (资讯) to the internal entry shape. */
export function mapItem(raw) {
  const links = raw.links || {};
  return {
    id: str(raw.id),
    title: str(raw.title),
    originalTitle: str(raw.originalTitle),
    summary: str(raw.summary),
    sourceName: str(raw.source?.name),
    urlAihot: classifyAihotUrl(links.aihot),
    urlOriginal: classifyAihotUrl(links.original),
    publishedAt: str(raw.publishedAt),   // null stays null; never substitute discoveredAt
    discoveredAt: str(raw.discoveredAt),
    category: str(raw.category),
    categoryKey: CATEGORY_KEYS.has(raw.category) ? raw.category : 'other',
    score: num(raw.score),
    selected: typeof raw.selected === 'boolean' ? raw.selected : null,
    reason: firstTruthy(raw.reason),      // retained, not displayed
    attribution: raw.attribution ? { name: str(raw.attribution.name), url: str(raw.attribution.url) } : null,
  };
}

/** Map one raw hot-topic to the internal entry shape. */
export function mapHot(raw, index) {
  const links = raw.links || {};
  const sourceNames = Array.isArray(raw.sourceNames) ? raw.sourceNames.map(str) : [];
  return {
    rank: typeof raw.rank === 'number' ? raw.rank : index + 1,
    rankUnconfirmed: typeof raw.rank !== 'number',
    title: str(raw.title),
    sourceName: str(raw.source?.name ?? raw.source),
    sourceNames,
    sourceCount: num(raw.sourceCount),
    signalCount: num(raw.signalCount),
    participantCount: num(raw.participantCount),
    latestAt: str(raw.latestAt),
    urlAihot: classifyAihotUrl(links.aihot),
    urlStory: classifyAihotUrl(links.story),
    urlOriginal: classifyAihotUrl(links.original),
  };
}

const CATEGORY_KEYS = new Set(['ai-models', 'ai-products', 'industry', 'paper', 'tip', 'opinion']);

function parseBody(body) {
  if (body == null || body === '') return null;
  try { return JSON.parse(body); } catch { return undefined; } // undefined = non-JSON
}

function toIso(v) {
  if (v == null) return null;
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v).toISOString();
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return v;
  return null;
}

function entriesFromCache(recResult, kind, limit = 10) {
  // 304/throttled/短期失败降级：正文来自 scheduler 缓存（同一缓存键已验证过），重建展示条目。
  const raw = parseBody(recResult.snapshot?.body);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const arr = kind === 'items' ? raw.items : (Array.isArray(raw.items) ? raw.items : raw.hot);
  if (!Array.isArray(arr)) return null;
  const cap = kind === 'items' ? limit : 10;
  return {
    entries: arr.slice(0, cap).map((e, i) => (kind === 'items' ? mapItem(e) : mapHot(e, i))),
    notice: firstTruthy(raw.notice),
    schemaVersion: Number.isFinite(raw.schemaVersion) ? raw.schemaVersion : null,
    page: kind === 'items' && raw.page && typeof raw.page === 'object'
      ? { count: num(raw.page.count), hasMore: raw.page.hasMore === true } : null,
    attribution: raw.attribution ? { name: str(raw.attribution.name), url: str(raw.attribution.url) } : null,
    hotTotal: kind === 'hot' ? num(raw.count) : null,
  };
}

function endpointState(recResult, parsed, kind, maxStaleMs, limit = 10) {
  const snap = recResult.snapshot || {};
  const category = recResult.category || snap.lastStatus || 'unavailable';
  const httpStatus = typeof recResult.status === 'number' ? recResult.status : null;
  const base = {
    status: category,
    httpStatus,
    lastVerifiedAt: toIso(snap.lastVerifiedAt),
    contentChangedAt: toIso(snap.contentChangedAt),
    expiresAt: toIso(snap.expiresAt),
    stale: snap.stale ?? false,
    error: recResult.error ?? null,
    retryAfterMs: recResult.retryAfterMs ?? null,
    notice: null,
    schemaVersion: null,
    page: null,
    attribution: null,
    entries: [],
    hotTotal: null,
  };

  if (category === 'throttled') {
    return { ...base, status: 'throttled', ...(entriesFromCache(recResult, kind, limit) || {}) };
  }
  if (category === 'no-cache') return { ...base, status: 'no-cache' };
  // 304（含 cached）：本轮无正文，复用缓存快照；状态标 unchanged。
  // scheduler 已在 304 时刷新 lastVerifiedAt/expiresAt 并保留正文，展示由 display.mjs 负责。
  if (recResult.status === 304 || category === 'not-modified') {
    return { ...base, status: 'unchanged', ...(entriesFromCache(recResult, kind, limit) || {}) };
  }
  const fatal = ['rate-limited', 'upstream-error', 'timeout', 'aborted', 'network-error', 'edge-blocked', 'client-error', 'unexpected-status'];
  if (fatal.includes(category)) {
    // 短期失败沿用自身已验证缓存直到超过 maxStaleMs（Plan §4.5 / D9），展示层按 expiresAt 控制隐藏。
    return { ...base, status: category, ...(entriesFromCache(recResult, kind, limit) || {}) };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...base, status: 'invalid-response' };
  }
  if (!Number.isFinite(parsed.schemaVersion)) return { ...base, status: 'invalid-response' };
  base.schemaVersion = parsed.schemaVersion;
  base.notice = firstTruthy(parsed.notice);
  base.attribution = parsed.attribution
    ? { name: str(parsed.attribution.name), url: str(parsed.attribution.url) }
    : null;

  const rawArray = kind === 'items' ? parsed.items : (Array.isArray(parsed.items) ? parsed.items : parsed.hot);
  if (!Array.isArray(rawArray)) return { ...base, status: 'invalid-response' };

  if (kind === 'items') {
    base.entries = rawArray.slice(0, limit).map(mapItem);
    if (parsed.page && typeof parsed.page === 'object') {
      base.page = { count: num(parsed.page.count), hasMore: parsed.page.hasMore === true };
    }
  } else {
    base.entries = rawArray.slice(0, 10).map(mapHot);
    base.hotTotal = num(parsed.count);
  }
  // 200 with empty array clears the old list (entries=[]), which is what we return.
  return base;
}

function overallOf(states) {
  const values = Object.values(states);
  const good = s => ['ok', 'unchanged', 'throttled'].includes(s.status) && !s.stale;
  if (values.every(good)) return 'ok';
  if (values.some(good)) return 'partial';
  if (values.some(s => s.expiresAt != null && s.stale)) return 'stale';
  return 'unavailable';
}

/**
 * collectAihot({ config, scheduler, now }) -> V2.aihot contract object.
 * - config: { enabled, limit, window, maxStaleMs, requestTimeoutMs, totalBudgetMs, actor }
 * - scheduler: optional injected scheduler (tests / process-level singleton); created from config when absent.
 * - now: optional clock (ms).
 */
export async function collectAihot(opts = {}) {
  const config = opts.config || {};
  const maxStaleMs = config.maxStaleMs ?? 180 * 60_000;
  const limit = config.limit ?? 10;
  const window = config.window ?? '24h';
  const now = opts.now || (() => Date.now());

  const itemsUrl = `https://aihot.news/api/v1/items?mode=selected&window=${window}&limit=${limit}`;
  const urls = { items: itemsUrl, hot: ENDPOINTS.hot };

  const sched = opts.scheduler || createAihotScheduler({
    now,
    config: {
      minIntervalMs: 60_000,
      cacheMaxAgeMs: 60_000,
      maxStaleMs,
      retryMinRemainingMs: config.retryMinRemainingMs ?? 1500,
      requestTimeoutMs: config.requestTimeoutMs ?? 3000,
      actor: config.actor ?? null,
    },
  });

  const budget = opts.budget || null; // { signal, remaining() }
  const started = now();

  const call = async kind => {
    const result = await sched.request(urls[kind], { budget });
    const parsed = parseBody(result.body);
    const state = endpointState(result, parsed, kind, maxStaleMs, limit);
    return { result, state };
  };

  const [items, hot] = await Promise.all([call('items'), call('hot')]);
  const spentMs = now() - started;

  return {
    enabled: true,
    contractVersion: 1,
    overall: overallOf({ items: items.state, hot: hot.state }),
    maxStaleMs,
    endpoints: { items: items.state, hot: hot.state },
    budget: { spentMs, exhausted: budget?.exhausted?.() ?? false },
  };
}

/** Remove the whole `aihot` key from V2 for the static-export persistence path. */
export function forPersistence(V2) {
  if (!V2 || typeof V2 !== 'object' || !('aihot' in V2)) return V2;
  const { aihot, ...rest } = V2;
  void aihot;
  return rest;
}

export { ENDPOINTS, CATEGORY_KEYS };
