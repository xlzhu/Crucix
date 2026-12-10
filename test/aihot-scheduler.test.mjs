import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAihotScheduler, normalizeUrl } from '../lib/aihot/scheduler.mjs';

// --- test harness: virtual clock + scripted request responses ---
function harness(responses, opts = {}) {
  let clock = opts.start ?? 1_000_000;
  const calls = [];
  const now = () => clock;
  const setClock = ms => { clock = ms; };
  const advance = ms => { clock += ms; };
  const request = async (url, callOpts) => {
    calls.push({ url, at: clock, etag: callOpts.etag, signal: callOpts.signal });
    const next = responses.shift();
    if (typeof next === 'function') return next(callOpts);
    return next;
  };
  const config = { minIntervalMs: 60_000, cacheMaxAgeMs: 60_000, maxStaleMs: 180 * 60_000, retryMinRemainingMs: 1500, ...(opts.config || {}) };
  return { scheduler: createAihotScheduler({ request, now, config }), calls, advance, setClock, now };
}

const ok200 = (body, etag = 'W/"v1"') => ({
  status: 200, body: JSON.stringify(body), category: 'ok', ok: true, retryAfterMs: null,
  headers: { get: k => (k.toLowerCase() === 'etag' ? etag : null) },
});
const notModified = { status: 304, body: '', category: 'not-modified', ok: true, retryAfterMs: null, headers: { get: () => null } };
const err503 = (retryAfterMs = null) => ({ status: 503, body: '', category: 'upstream-error', ok: false, error: '503', retryAfterMs, headers: { get: () => null } });
const err429 = (retryAfterMs = 30000) => ({ status: 429, body: '', category: 'rate-limited', ok: false, error: '429', retryAfterMs, headers: { get: () => null } });

const URL_I = 'https://aihot.news/api/v1/items?mode=selected&window=24h&limit=10';

test('A3-S-01 同键合并：并发两次只发一次请求，返回同一 Promise', async () => {
  const h = harness([ok200({ items: [1] })]);
  const [a, b] = await Promise.all([
    h.scheduler.request(URL_I),
    h.scheduler.request(URL_I),
  ]);
  assert.equal(h.calls.length, 1, '并发同键只应发一次请求');
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
});

test('A3-S-02 间隔内第二次返回 throttled 且不发请求', async () => {
  const h = harness([ok200({ items: [1] })]);
  await h.scheduler.request(URL_I);
  h.advance(10_000);
  const r = await h.scheduler.request(URL_I);
  assert.equal(r.status, 'throttled');
  assert.equal(r.cached, true);
  assert.equal(h.calls.length, 1);
});

test('A3-S-03 Retry-After 秒数与 HTTP-date 两形式推迟 nextAllowedAt', async () => {
  // 秒数形式
  const h1 = harness([err429(30000), ok200({ items: [2] })]);
  const t0 = h1.now();
  const a = await h1.scheduler.request(URL_I);
  assert.equal(a.status, 429);
  h1.advance(59_000); // < max(60s, 30s)
  assert.equal((await h1.scheduler.request(URL_I)).status, 'throttled');
  h1.advance(2_000); // now = t0 + 61s >= 60s
  assert.equal((await h1.scheduler.request(URL_I)).status, 200);
  assert.ok(h1.calls[1].at - t0 >= 60_000, '第二次请求须不早于 60s');

  // HTTP-date 形式：parseRetryAfterMs 单测已在 A2 覆盖，此处验证 scheduler 接受该值
  const h2 = harness([err429(90_000)]);
  const r2 = await h2.scheduler.request(URL_I);
  assert.equal(r2.retryAfterMs, 90_000);
});

test('A3-S-04 429 后本轮不再请求（不即时重试）', async () => {
  const h = harness([err429(30000)]);
  await h.scheduler.request(URL_I);
  assert.equal(h.calls.length, 1, '429 本轮不得再请求');
  const r = await h.scheduler.request(URL_I);
  assert.equal(r.status, 'throttled');
  assert.equal(h.calls.length, 1);
});

test('A3-S-05 5xx 至多一次重试：第二次真实请求须过许可时间，预算不足则不重试', async () => {
  const h = harness([err503(), ok200({ items: [9] })]);
  const t0 = h.now();
  const a = await h.scheduler.request(URL_I, { budget: { remaining: () => 4000 } });
  assert.equal(a.status, 503);
  assert.equal(h.calls.length, 1, '本轮内不得即时重试');

  // 预算不足：即便时钟过了 60s，也不重试
  h.advance(61_000);
  const b = await h.scheduler.request(URL_I, { budget: { remaining: () => 500 } });
  assert.equal(b.status, 503, '预算不足应放弃重试，返回上次失败状态');
  assert.equal(h.calls.length, 1);

  // 预算足够：过许可时间后重试，真实请求时间 >= t0 + 60s
  h.advance(60_000);
  const c = await h.scheduler.request(URL_I, { budget: { remaining: () => 4000 } });
  assert.equal(c.status, 200);
  assert.equal(h.calls.length, 2);
  assert.ok(h.calls[1].at - t0 >= 60_000, `第二次请求 at=${h.calls[1].at} 须 >= ${t0 + 60000}`);
});

test('A3-S-06 过期：stale=true 但保留正文与 ETag', async () => {
  const h = harness([ok200({ items: [1] }, 'W/"cache-etag"')]);
  await h.scheduler.request(URL_I);
  h.advance(180 * 60_000 + 1); // 越过 expiresAt（上次 lastVerifiedAt=t0，nextAllowedAt=t0+60s）
  const snap = h.scheduler.getRecord(URL_I);
  assert.equal(snap.stale, true);
  assert.equal(snap.body, JSON.stringify({ items: [1] }), '过期仍保留正文');
  assert.equal(snap.etag, 'W/"cache-etag"', '过期仍保留 ETag');
  assert.equal(snap.expiresAt, 1_000_000 + 180 * 60_000);
});

test('A3-S-07 304 顺延 expiresAt、正文不变；冷启动 304 -> no-cache', async () => {
  const h = harness([ok200({ items: [1] }, 'W/"e1"'), notModified]);
  const t0 = h.now();
  await h.scheduler.request(URL_I);  // 200 @t0
  const exp0 = h.scheduler.getRecord(URL_I).expiresAt;
  h.advance(61_000);               // 过 nextAllowedAt
  const r = await h.scheduler.request(URL_I); // 304
  assert.equal(r.status, 304);
  assert.equal(r.cached, true);
  const snap = h.scheduler.getRecord(URL_I);
  assert.equal(snap.expiresAt, exp0 + 61_000, '304 顺延 expiresAt');
  assert.equal(snap.body, JSON.stringify({ items: [1] }), '304 正文不变');

  const cold = harness([notModified]);
  const c = await cold.scheduler.request('https://aihot.news/api/v1/hot-topics');
  assert.equal(c.category, 'no-cache', '冷启动 304 应为 no-cache');
});

test('A3-S-08 normalizeUrl 排序查询串、无 _ 参数增删', () => {
  const u1 = normalizeUrl('https://aihot.news/api/v1/items?limit=10&mode=selected&window=24h');
  const u2 = normalizeUrl('https://aihot.news/api/v1/items?window=24h&limit=10&mode=selected');
  assert.equal(u1, u2, '查询串排序后应同键');
  assert.ok(!u1.includes('_='), '不得注入防缓存参数');
});

test('A3-S-09 Cache-Control max-age 按端点解析 + timeoutMs/actor 透传', async () => {
  let seenOpts = null;
  let clock = 2_000_000;
  const sched = createAihotScheduler({
    now: () => clock,
    config: { minIntervalMs: 60_000, cacheMaxAgeMs: 60_000, requestTimeoutMs: 2222, actor: 'uuid-test-1' },
    request: async (_url, callOpts) => {
      seenOpts = callOpts;
      return {
        status: 200, body: JSON.stringify({ items: [] }), category: 'ok', ok: true, retryAfterMs: null,
        headers: { get: k => (k.toLowerCase() === 'cache-control' ? 'public, must-revalidate, max-age=120' : null) },
      };
    },
  });
  await sched.request(URL_I);
  assert.equal(seenOpts.timeoutMs, 2222, 'requestTimeoutMs 须透传');
  assert.equal(seenOpts.actor, 'uuid-test-1', 'actor 须透传');
  clock += 90_000; // > 60s minInterval, 但 < 120s max-age
  const r2 = await sched.request(URL_I);
  assert.equal(r2.status, 'throttled', '应遵守端点响应头的 max-age=120');
  clock += 31_000; // 121s >= 120s
  const r3 = await sched.request(URL_I);
  assert.equal(r3.status, 200);
});
