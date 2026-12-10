import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectAihot, forPersistence, mapItem, mapHot, CATEGORY_KEYS } from '../lib/aihot/collect.mjs';

const S = 'AIHOT-SENTINEL-collect';

function fakeScheduler(itemsResult, hotResult) {
  const map = new Map();
  const q = { items: itemsResult, hot: hotResult };
  const scheduler = {
    request: async (url) => {
      const kind = url.includes('/hot-topics') ? 'hot' : 'items';
      const value = q[kind];
      const ret = typeof value === 'function' ? value() : value;
      map.set(kind, ret);
      return ret;
    },
    get maxStaleMs() { return 180 * 60_000; },
  };
  return { scheduler, map };
}

const okRes = (payload, status = 200) => ({
  status, category: 'ok', ok: true, cached: false, retryAfterMs: null, error: null,
  body: JSON.stringify(payload),
  snapshot: { lastVerifiedAt: '2026-11-21T10:00:00.000Z', contentChangedAt: '2026-11-21T10:00:00.000Z', expiresAt: '2026-11-21T13:00:00.000Z', stale: false },
});

const itemsPayload = (over = {}) => ({
  schemaVersion: 1, notice: null,
  items: [{
    id: 'i1', title: `${S} 标题`, originalTitle: 'Original title', summary: `${S} 摘要`,
    source: { name: `${S} 来源` }, links: { aihot: 'https://aihot.news/items/i1', original: 'https://example.com/a' },
    publishedAt: '2026-11-21T09:00:00Z', discoveredAt: '2026-11-21T09:30:00Z',
    category: 'paper', score: 7, selected: true, reason: 'editor pick',
    attribution: { name: 'AIHOT', url: 'https://aihot.news' },
    ...over,
  }],
  page: { count: 1, hasMore: false },
  ...(over.__top || {}),
});
const hotPayload = () => ({
  schemaVersion: 1, count: 1,
  items: [{
    rank: 1, title: `${S} 热点`, source: { name: 'Src' },
    sourceNames: ['A', 'B'], sourceCount: 2, signalCount: 5, participantCount: 7,
    latestAt: '2026-11-21T09:00:00Z',
    links: { aihot: 'https://aihot.news/items/h1', story: 'https://aihot.news/story/uuid-1', original: 'https://example.com/h' },
    storyPublicId: 'uuid-1', id: 'h1',
  }],
});

test('A3-C-01 字段映射逐项对照 §2.3', async () => {
  const { scheduler } = fakeScheduler(okRes(itemsPayload()), okRes(hotPayload()));
  const v = await collectAihot({ scheduler, config: { maxStaleMs: 180 * 60_000 } });
  assert.equal(v.contractVersion, 1);
  assert.equal(v.endpoints.items.status, 'ok');
  const it = v.endpoints.items.entries[0];
  assert.equal(it.title, `${S} 标题`);
  assert.equal(it.sourceName, `${S} 来源`);
  assert.equal(it.publishedAt, '2026-11-21T09:00:00Z');
  assert.equal(it.discoveredAt, '2026-11-21T09:30:00Z');
  assert.equal(it.categoryKey, 'paper');
  assert.equal(it.score, 7);
  assert.equal(it.selected, true);
  assert.equal(it.reason, 'editor pick');
  assert.equal(it.urlAihot.role, 'self');
  assert.equal(it.urlOriginal.role, 'external');
  assert.deepEqual(it.attribution, { name: 'AIHOT', url: 'https://aihot.news' });
  const hot = v.endpoints.hot.entries[0];
  assert.equal(hot.rank, 1);
  assert.deepEqual(hot.sourceNames, ['A', 'B']);
  assert.equal(hot.participantCount, 7);
  assert.equal(hot.urlStory.role, 'story');
  assert.equal(v.endpoints.hot.hotTotal, 1);
});

test('A3-C-02 null / 缺可选字段 / 未知分类 / 新增未知字段', async () => {
  const base = itemsPayload();
  const p = base.items[0];
  p.originalTitle = null; p.summary = null; p.category = 'news-flavor'; p.score = null;
  p.newUnknownField = `${S}-ignore`;
  p.publishedAt = null;
  const { scheduler } = fakeScheduler(okRes(base), okRes(hotPayload()));
  const v = await collectAihot({ scheduler });
  const it = v.endpoints.items.entries[0];
  assert.equal(it.originalTitle, null);
  assert.equal(it.summary, null);
  assert.equal(it.categoryKey, 'other', '未知分类 -> other');
  assert.equal(it.category, 'news-flavor', '原样保留 category 文本');
  assert.equal(it.score, null);
  assert.equal(it.publishedAt, null, 'publishedAt=null 不得用 discoveredAt 顶替');
  assert.equal('newUnknownField' in it, false, '未知字段忽略');
});

test('A3-C-03 非数组 / 缺 schemaVersion -> invalid-response，不当作 0 条成功', async () => {
  const bad1 = { schemaVersion: 1, items: 'not-array' };
  const bad2 = { items: [] };
  for (const bad of [bad1, bad2]) {
    const { scheduler } = fakeScheduler(okRes(bad), okRes(hotPayload()));
    const v = await collectAihot({ scheduler });
    assert.equal(v.endpoints.items.status, 'invalid-response');
    assert.equal(v.endpoints.items.entries.length, 0);
  }
});

test('A3-C-04 200 空列表清空旧条目', async () => {
  const { scheduler } = fakeScheduler(okRes({ schemaVersion: 1, items: [], page: { count: 0 } }), okRes(hotPayload()));
  const v = await collectAihot({ scheduler });
  assert.equal(v.endpoints.items.status, 'ok');
  assert.equal(v.endpoints.items.entries.length, 0);
});

test('A3-C-05 冷启动 304 -> no-cache，不显示 0 条成功', async () => {
  const noCache = { status: 304, category: 'no-cache', ok: true, cached: false, body: '', snapshot: {} };
  const { scheduler } = fakeScheduler(noCache, okRes(hotPayload()));
  const v = await collectAihot({ scheduler });
  assert.equal(v.endpoints.items.status, 'no-cache');
  assert.equal(v.overall, 'partial');
});

test('A3-C-06 端点交叉失败：一端正常一端失败 -> partial', async () => {
  const fail = { status: 503, category: 'upstream-error', ok: false, cached: false, body: '', error: '503', snapshot: {} };
  const { scheduler } = fakeScheduler(okRes(itemsPayload()), fail);
  const v = await collectAihot({ scheduler });
  assert.equal(v.overall, 'partial');
  assert.equal(v.endpoints.items.status, 'ok');
  assert.equal(v.endpoints.hot.status, 'upstream-error');
});

test('A3-C-07 304 复用缓存正文重建条目', async () => {
  const cached = {
    status: 304, category: 'not-modified', ok: true, cached: true, body: '', retryAfterMs: null, error: null,
    snapshot: {
      body: JSON.stringify(itemsPayload()), lastVerifiedAt: '2026-11-21T10:01:00.000Z',
      expiresAt: '2026-11-21T13:01:00.000Z', stale: false,
    },
  };
  const { scheduler } = fakeScheduler(cached, okRes(hotPayload()));
  const v = await collectAihot({ scheduler });
  assert.equal(v.endpoints.items.status, 'unchanged');
  assert.equal(v.endpoints.items.entries.length, 1);
  assert.equal(v.endpoints.items.entries[0].title, `${S} 标题`);
});

test('A3-C-08 forPersistence 删除整个 aihot 键', () => {
  const V2 = { meta: { x: 1 }, aihot: { entries: [S] }, news: [] };
  const p = forPersistence(V2);
  assert.equal('aihot' in p, false);
  assert.deepEqual(p.meta, { x: 1 });
  assert.equal('aihot' in V2, true, '原对象不变');
  assert.deepEqual(forPersistence({ news: [] }), { news: [] });
});

test('A3-C-09 未知分类常量表精确', () => {
  assert.ok(CATEGORY_KEYS.has('paper'));
  assert.ok(!CATEGORY_KEYS.has('news-flavor'));
});

test('A3-C-10 数字时间戳规范化为 ISO UTC + 失败分支保留未过期缓存 + limit 生效', async () => {
  const { createAihotScheduler } = await import('../lib/aihot/scheduler.mjs');
  let clock = Date.parse('2026-11-21T10:00:00.000Z');
  const manyItems = {
    schemaVersion: 1,
    items: Array.from({ length: 15 }, (_, i) => ({ id: `i${i}`, title: `${S}-${i}`, links: {} })),
    page: { count: 15, hasMore: false },
  };
  let itemsCalls = 0;
  const sched = createAihotScheduler({
    now: () => clock,
    config: { minIntervalMs: 60_000, maxStaleMs: 180 * 60_000 },
    request: async (url) => {
      if (url.includes('/hot-topics')) {
        return { status: 200, category: 'ok', ok: true, body: JSON.stringify(hotPayload()), headers: { get: () => 'W/"h1"' } };
      }
      itemsCalls += 1;
      if (itemsCalls === 1) {
        return { status: 200, category: 'ok', ok: true, body: JSON.stringify(manyItems), headers: { get: () => 'W/"i1"' } };
      }
      return { status: 503, category: 'upstream-error', ok: false, body: '', error: '503', headers: { get: () => null } };
    },
  });

  const v1 = await collectAihot({ scheduler: sched, now: () => clock, config: { limit: 12, maxStaleMs: 180 * 60_000 } });
  assert.equal(v1.endpoints.items.entries.length, 12, 'limit=12 不得被硬编码截断为 10');
  assert.equal(v1.endpoints.items.lastVerifiedAt, '2026-11-21T10:00:00.000Z');
  assert.equal(v1.endpoints.items.expiresAt, '2026-11-21T13:00:00.000Z');

  // 2 分钟后 items 返回 503，但未过 180 分钟：须保留旧缓存条目
  clock += 120_000;
  const v2 = await collectAihot({ scheduler: sched, now: () => clock, config: { limit: 12, maxStaleMs: 180 * 60_000 } });
  assert.equal(v2.endpoints.items.status, 'upstream-error');
  assert.equal(v2.endpoints.items.entries.length, 12, '短期失败须保留已验证旧缓存直到超限');
  assert.equal(v2.endpoints.items.expiresAt, '2026-11-21T13:00:00.000Z');
  assert.equal(v2.overall, 'partial');
});
