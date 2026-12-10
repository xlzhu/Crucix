import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAihotDisplay, withDisplayView } from '../lib/aihot/display.mjs';

const T0 = Date.parse('2026-11-21T10:00:00.000Z');

function view(over = {}) {
  return {
    enabled: true, contractVersion: 1, overall: 'ok', maxStaleMs: 180 * 60_000,
    endpoints: {
      items: {
        status: 'ok', httpStatus: 200,
        lastVerifiedAt: '2026-11-21T10:00:00.000Z', contentChangedAt: '2026-11-21T10:00:00.000Z',
        expiresAt: '2026-11-21T13:00:00.000Z', stale: false, notice: null,
        entries: [{ id: 'i1', title: 'AIHOT-SENTINEL' }],
      },
      hot: {
        status: 'ok', httpStatus: 200,
        lastVerifiedAt: '2026-11-21T10:00:00.000Z', expiresAt: '2026-11-21T13:00:00.000Z',
        stale: false, entries: [{ rank: 1, title: 'hot' }],
      },
    },
    budget: { spentMs: 100, exhausted: false },
    ...over,
  };
}

test('A4-DISP-01 纯函数不改写输入视图', () => {
  const v = view();
  const before = JSON.stringify(v);
  const out = buildAihotDisplay(v, T0);
  assert.equal(JSON.stringify(v), before, '输入对象未被修改');
  assert.notEqual(out, v, '返回新对象');
  assert.notEqual(out.endpoints.items, v.endpoints.items);
});

test('A4-DISP-02 到期隐藏正文但保留 expiresAt/stale 计算', () => {
  const v = view();
  const out = buildAihotDisplay(v, Date.parse('2026-11-21T13:00:01.000Z'));
  assert.equal(out.endpoints.items.stale, true);
  assert.equal(out.endpoints.items.visible, false);
  assert.equal(out.endpoints.items.entries.length, 0);
  assert.equal(out.endpoints.items.expiresAt, v.endpoints.items.expiresAt);
  // 原视图正文仍在（内部缓存不删）
  assert.equal(v.endpoints.items.entries.length, 1);
});

test('A4-DISP-03 未到期可见，条目为副本', () => {
  const v = view();
  const out = buildAihotDisplay(v, T0 + 1000);
  assert.equal(out.endpoints.items.visible, true);
  assert.equal(out.endpoints.items.entries.length, 1);
  assert.notEqual(out.endpoints.items.entries[0], v.endpoints.items.entries[0], '条目浅拷贝');
});

test('A4-DISP-04 expiresAt 为 null 一律不展示', () => {
  const v = view();
  v.endpoints.items.expiresAt = null;
  const out = buildAihotDisplay(v, T0);
  assert.equal(out.endpoints.items.visible, false);
  assert.equal(out.endpoints.items.stale, true);
});

test('A4-DISP-05 enabled=false / 无 view 返回 null', () => {
  assert.equal(buildAihotDisplay(null, T0), null);
  assert.equal(buildAihotDisplay(view({ enabled: false }), T0), null);
});

test('A4-DISP-06 withDisplayView 外层浅拷贝：currentData.aihot 原对象未被改写（P1-1）', () => {
  const aihotInternal = view();
  const currentData = { meta: { ts: 1 }, aihot: aihotInternal, revision: 3 };
  const internalSnapshot = JSON.stringify(aihotInternal);
  const outbound = withDisplayView(currentData, Date.parse('2026-11-21T13:00:01Z'));
  assert.notEqual(outbound, currentData, '返回新对象');
  assert.notEqual(outbound.aihot, aihotInternal, 'aihot 是新展示视图，不是原对象');
  assert.equal(JSON.stringify(aihotInternal), internalSnapshot, '内部缓存未被展示视图覆盖');
  assert.equal(currentData.revision, 3, '未推 revision');
  assert.equal(outbound.endpoints, undefined, '外层字段保留');
  assert.equal(outbound.meta.ts, 1);
  assert.equal(outbound.aihot.endpoints.items.visible, false, '展示视图按 now 计算为隐藏');
});

test('A4-DISP-07 withDisplayView 无 aihot 时原样返回（默认关闭零变化）', () => {
  const payload = { meta: { ts: 1 }, revision: 2 };
  assert.equal(withDisplayView(payload, T0), payload);
});

test('A4-DISP-08 合法 200 空列表保持 visible=true/stale=false，不误判过期', () => {
  const v = view();
  v.endpoints.items.entries = [];
  const out = buildAihotDisplay(v, T0 + 1000);
  assert.equal(out.endpoints.items.stale, false);
  assert.equal(out.endpoints.items.visible, true);
  assert.deepEqual(out.endpoints.items.entries, []);
});

test('A4-DISP-09 端到端串联：scheduler -> collectAihot -> buildAihotDisplay 全生命周期', async () => {
  const { createAihotScheduler } = await import('../lib/aihot/scheduler.mjs');
  const { collectAihot } = await import('../lib/aihot/collect.mjs');
  let clock = T0;
  let round = 0;
  const sched = createAihotScheduler({
    now: () => clock,
    config: { minIntervalMs: 60_000, maxStaleMs: 180 * 60_000 },
    request: async (url, { etag }) => {
      round += 1;
      const isHot = url.includes('/hot-topics');
      if (round <= 2) {
        const body = isHot
          ? { schemaVersion: 1, count: 1, items: [{ rank: 1, title: 'HOT-E2E', links: {} }] }
          : { schemaVersion: 1, items: [{ id: '1', title: 'ITEM-E2E', links: {} }], page: { count: 1, hasMore: false } };
        return { status: 200, category: 'ok', ok: true, body: JSON.stringify(body), headers: { get: k => (k === 'etag' ? 'W/"e1"' : null) } };
      }
      if (round <= 4) {
        assert.equal(etag, 'W/"e1"', '次轮必须携带 ETag');
        return { status: 304, category: 'not-modified', ok: true, body: '', headers: { get: () => null } };
      }
      return { status: 503, category: 'upstream-error', ok: false, body: '', error: '503', headers: { get: () => null } };
    },
  });

  // 1) 首轮 200 -> 展示视图可见且有条目
  const raw1 = await collectAihot({ scheduler: sched, now: () => clock, config: { maxStaleMs: 180 * 60_000 } });
  const d1 = buildAihotDisplay(raw1, clock);
  assert.equal(d1.overall, 'ok');
  assert.equal(d1.endpoints.items.visible, true);
  assert.equal(d1.endpoints.items.entries[0].title, 'ITEM-E2E');

  // 2) 2 分钟后 304 -> 顺延 expiresAt，正文恢复/保持展示
  clock += 120_000;
  const raw2 = await collectAihot({ scheduler: sched, now: () => clock, config: { maxStaleMs: 180 * 60_000 } });
  const d2 = buildAihotDisplay(raw2, clock);
  assert.equal(d2.endpoints.items.status, 'unchanged');
  assert.equal(d2.endpoints.items.expiresAt, new Date(clock + 180 * 60_000).toISOString());
  assert.equal(d2.endpoints.items.entries.length, 1);

  // 3) 再过 2 分钟 503 失败 -> 未超 180min 仍保留旧缓存展示
  clock += 120_000;
  const raw3 = await collectAihot({ scheduler: sched, now: () => clock, config: { maxStaleMs: 180 * 60_000 } });
  const d3 = buildAihotDisplay(raw3, clock);
  assert.equal(d3.endpoints.items.status, 'upstream-error');
  assert.equal(d3.endpoints.items.stale, false);
  assert.equal(d3.endpoints.items.visible, true);
  assert.equal(d3.endpoints.items.entries.length, 1);

  // 4) 时钟推进越过 expiresAt（无新 sweep）-> 读取路径自动置 stale=true、清空展示条目、overall=stale
  const dExpired = buildAihotDisplay(raw3, Date.parse(d3.endpoints.items.expiresAt) + 1);
  assert.equal(dExpired.overall, 'stale');
  assert.equal(dExpired.endpoints.items.stale, true);
  assert.equal(dExpired.endpoints.items.visible, false);
  assert.deepEqual(dExpired.endpoints.items.entries, []);
});
