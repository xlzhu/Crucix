import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBudget } from '../lib/aihot/budget.mjs';
import { collectAihot } from '../lib/aihot/collect.mjs';

test('A6-B-01 预算耗尽即 abort 同一 signal，exhausted 置位', () => {
  let clock = 1000;
  let timerFn = null;
  const controller = new AbortController();
  const budget = createBudget(4000, {
    now: () => clock,
    setTimer: (fn) => { timerFn = fn; return 1; },
    clearTimer: () => {},
    makeController: () => controller,
  });
  assert.equal(budget.remaining(), 4000);
  assert.equal(budget.exhausted(), false);
  clock = 2500;
  assert.equal(budget.remaining(), 2500, 'remaining 单调递减：4000-(2500-1000)');
  timerFn(); // 触发预算耗尽
  assert.equal(budget.exhausted(), true);
  assert.equal(controller.signal.aborted, true);
  assert.equal(budget.remaining(), 2500, 'abort 不改变 remaining（按时钟：4000-(2500-1000)）');
});

test('A6-B-02 remaining 不为负，dispose 清理 timer', () => {
  let cleared = false;
  const budget = createBudget(100, { now: () => 0, setTimer: () => 7, clearTimer: () => { cleared = true; } });
  assert.equal(budget.remaining(), 100);
  budget.dispose();
  assert.equal(cleared, true);
});

test('A6-B-03 两端点并行发起 + 预算耗尽取消 + 额外耗时 ≤ 预算+500ms', async () => {
  const started = Date.now();
  const BUDGET = 300;
  const budget = createBudget(BUDGET);
  const starts = [];
  // 注入 scheduler：两个端点各返回一个"挂起直到 signal abort"的 Promise，模拟慢上游。
  const scheduler = {
    request: (url, opts) => new Promise(resolve => {
      starts.push({ url, at: Date.now() });
      if (opts.budget?.signal?.aborted) return resolve({ status: null, category: 'aborted', ok: false, snapshot: {} });
      opts.budget.signal.addEventListener('abort', () => resolve({ status: null, category: 'aborted', ok: false, error: 'budget', snapshot: {} }), { once: true });
    }),
    get maxStaleMs() { return 180 * 60_000; },
  };
  try {
    const v = await collectAihot({ config: { totalBudgetMs: BUDGET }, scheduler, budget });
    const elapsed = Date.now() - started;
    assert.equal(starts.length, 2, '两端点都应发起请求');
    assert.ok(Math.abs(starts[0].at - starts[1].at) < 100, '两端点应并行发起（时间差 < 100ms，远小于 300ms 预算）');
    assert.ok(elapsed <= BUDGET + 500, `额外耗时 ${elapsed}ms 应 ≤ 预算 ${BUDGET}+500ms（800ms 统一容差）`);
    assert.equal(budget.exhausted(), true, '预算应耗尽');
    assert.ok(v.budget.spentMs <= BUDGET + 500);
  } finally {
    budget.dispose();
  }
});

test('A6-B-04 budget 对象传给 scheduler 的 request（接线验证）', async () => {
  let seenBudget = null;
  const scheduler = {
    request: async (url, opts) => { seenBudget = opts.budget; return { status: 304, category: 'not-modified', ok: true, cached: true, body: '', snapshot: {} }; },
  };
  const budget = createBudget(1000);
  await collectAihot({ config: {}, scheduler, budget });
  assert.equal(seenBudget, budget, 'collectAihot 须把同一 budget 传给每个端点');
  budget.dispose();
});
