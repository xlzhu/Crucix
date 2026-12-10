import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefing, mapWithConcurrency, MAX_CONCURRENCY, SERIES_IDS } from '../apis/sources/fred.mjs';

const okSeries = (id) => ({
  observations: [
    { date: '2026-12-08', value: '4.10' },
    { date: '2026-12-07', value: '4.05' },
    { date: '2026-12-06', value: '.' },
  ],
  id,
});

test('FRED-C-01 mapWithConcurrency 限制在飞任务数且保持结果顺序', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const items = Array.from({ length: 12 }, (_, i) => i);
  const results = await mapWithConcurrency(items, 3, async (n) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 5));
    inFlight--;
    return n * 10;
  });
  assert.equal(maxInFlight, 3, '并发峰值不得超过 limit');
  assert.deepEqual(results, items.map(n => n * 10), '结果顺序与输入一致');
});

test('FRED-C-02 limit 被夹到 [1, items.length]', async () => {
  let maxInFlight = 0;
  let inFlight = 0;
  const worker = async () => {
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 2));
    inFlight--;
  };
  await mapWithConcurrency([1, 2, 3], 99, worker);
  assert.equal(maxInFlight, 3, 'limit 不得超过条目数');
  maxInFlight = 0;
  await mapWithConcurrency([1, 2, 3], 0, worker);
  assert.equal(maxInFlight, 1, 'limit 不得小于 1');
});

test('FRED-C-03 默认并发上限为 4（HTTP/2 流安全值）', () => {
  assert.equal(MAX_CONCURRENCY, 4);
});

test('FRED-C-04 黄金序列 GOLDAMGBD228NLBM 已移除', () => {
  assert.equal(SERIES_IDS.includes('GOLDAMGBD228NLBM'), false);
  assert.equal(SERIES_IDS.length, 20);
});

test('FRED-C-05 briefing 记录 fetcher 返回的错误对象，不静默吞掉', async () => {
  let calls = 0;
  const fetcher = async (id) => {
    calls++;
    if (id === 'VIXCLS') return { error: 'HTTP 429: rate limited' };
    return okSeries(id);
  };
  const d = await briefing('fake-key', { fetcher, concurrency: 4 });
  assert.equal(calls, 20);
  assert.ok(Array.isArray(d.errors));
  assert.equal(d.errors.length, 1);
  assert.equal(d.errors[0].id, 'VIXCLS');
  assert.match(d.errors[0].error, /429/);
  assert.equal(d.indicators.some(x => x.id === 'VIXCLS'), false, '失败项不进入 indicators');
});

test('FRED-C-06 briefing 走有界并发，全部成功时无 errors', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const fetcher = async (id) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 3));
    inFlight--;
    return okSeries(id);
  };
  const d = await briefing('fake-key', { fetcher, concurrency: 2 });
  assert.equal(maxInFlight, 2);
  assert.equal(d.indicators.length, 20);
  assert.equal(d.errors, undefined, '无错误时不附加 errors 字段');
});

test('FRED-C-07 派生信号：收益率倒挂与高 VIX', async () => {
  const values = {
    T10Y2Y: '-0.45',
    T10Y3M: '-0.20',
    VIXCLS: '42',
    BAMLH0A0HYM2: '5.6',
  };
  const fetcher = async (id) => ({ observations: [{ date: '2026-12-08', value: values[id] ?? '1.0' }] });
  const d = await briefing('fake-key', { fetcher, concurrency: 4 });
  assert.equal(d.signals.length, 5);
  assert.ok(d.signals.some(s => s.includes('INVERTED (10Y-2Y)')));
  assert.ok(d.signals.some(s => s.includes('INVERTED (10Y-3M)')));
  assert.ok(d.signals.some(s => s.includes('VIX ELEVATED')));
  assert.ok(d.signals.some(s => s.includes('VIX EXTREME')));
  assert.ok(d.signals.some(s => s.includes('HIGH YIELD SPREAD')));
});

test('FRED-C-08 无 Key 时返回结构化错误且不发起请求', async () => {
  const d = await briefing('');
  assert.match(d.error, /No FRED API key/);
  assert.equal(d.indicators, undefined);
});
