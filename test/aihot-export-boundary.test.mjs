import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { synthesize, fetchAIHOT, resetAihotScheduler } from '../dashboard/inject.mjs';
import { forPersistence } from '../lib/aihot/collect.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..';

const MINIMAL_RAW = {
  crucix: { version: '2.0.0', timestamp: '2026-11-21T10:00:00.000Z', sourcesQueried: 29, sourcesOk: 29, sourcesFailed: 0 },
  sources: {},
  timing: {},
  errors: [],
};

test('A4-EB-01 export 上下文不采集 aihot（即使 enabled=true，且不依赖 runs/latest.json）', async () => {
  // 直接调用 synthesize 的 export 路径：无论环境如何，V2 无 aihot 键。
  const V2 = await synthesize(MINIMAL_RAW, { context: 'export' });
  assert.equal('aihot' in V2, false, '导出上下文不得挂载 aihot');

  // 默认（不传 opts）同样 fail-closed 到 export。
  const V2default = await synthesize(MINIMAL_RAW);
  assert.equal('aihot' in V2default, false, '默认上下文必须 export');
});

test('A4-EB-02 forPersistence 删除 aihot 且哨兵不进入序列化结果', () => {
  const SENTINEL = 'AIHOT-SENTINEL-export-boundary';
  const V2 = { meta: { ts: 1 }, news: [{ title: 'legit' }], aihot: { endpoints: { items: { entries: [{ title: SENTINEL }] } } } };
  const out = forPersistence(V2);
  const json = JSON.stringify(out);
  assert.equal(json.includes(SENTINEL), false, '哨兵正文不得进入 JSON');
  assert.equal('aihot' in out, false);
  assert.equal(json.includes('legit'), true, '既有 RSS/运行数据仍保留');
});

test('A4-EB-03 CLI --html 临时文件：既有注入正常且无 AIHOT 请求（R8-03，兼容干净解包目录）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aihot-eb-'));
  const htmlPath = join(dir, 'jarvis.html');
  const tpl = '<html><body><script>\nlet D = {"meta":{"ts":"OLD"}};\n</script></body></html>';
  writeFileSync(htmlPath, tpl, 'utf8');

  const latestPath = join(ROOT, 'runs/latest.json');
  const hadLatest = existsSync(latestPath);
  if (!hadLatest) {
    mkdirSync(join(ROOT, 'runs'), { recursive: true });
    writeFileSync(latestPath, JSON.stringify(MINIMAL_RAW), 'utf8');
  }
  try {
    // 故意启用 AIHOT：若 CLI 误走 live 上下文，会访问上游并在 stdout 留下请求痕迹。
    const out = execFileSync(process.execPath, [join(ROOT, 'dashboard/inject.mjs'), '--html', htmlPath, '--no-open'], {
      cwd: ROOT,
      env: { ...process.env, AIHOT_ENABLED: 'true', LLM_PROVIDER: 'off' },
      encoding: 'utf8',
      timeout: 30000,
    });
    const html = readFileSync(htmlPath, 'utf8');
    assert.match(html, /let D = \{/, '既有 D 注入仍正常');
    assert.ok(!html.includes('"aihot"'), '注入的 HTML 不得含 aihot 键');
    assert.equal(out.includes('[AIHOT]'), false, 'CLI 不得触发 AIHOT 采集日志');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    if (!hadLatest) rmSync(latestPath, { force: true });
  }
});

test('A4-EB-04 fetchAIHOT(live) 跨轮复用进程级调度器：60s 内第二次命中 throttled 不重复请求', async () => {
  resetAihotScheduler();
  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls += 1;
    const isHot = String(url).includes('/hot-topics');
    const body = isHot
      ? { schemaVersion: 1, count: 1, items: [{ rank: 1, title: 'AIHOT-SENTINEL-hot', links: {} }] }
      : { schemaVersion: 1, items: [{ id: '1', title: 'AIHOT-SENTINEL-item', links: {} }], page: { count: 1, hasMore: false } };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { etag: isHot ? 'W/"h1"' : 'W/"i1"', 'cache-control': 'public, max-age=60' },
    });
  };
  try {
    const cfg = { enabled: 'true', limit: '10', window: '24h', requestTimeoutMs: '3000', totalBudgetMs: '4000', retryMinRemainingMs: '1500', maxStaleMs: '10800000' };
    const r1 = await fetchAIHOT('live', { config: cfg });
    assert.equal(calls, 2, '首轮应并发请求 2 个端点');
    assert.equal(r1.endpoints.items.status, 'ok');
    assert.equal(typeof r1.endpoints.items.expiresAt, 'string', 'expiresAt 必须为 ISO 字符串');

    const r2 = await fetchAIHOT('live', { config: cfg });
    assert.equal(calls, 2, '60s 间隔内第二轮必须复用调度器，零新增上游请求');
    assert.equal(r2.endpoints.items.status, 'throttled');
    assert.equal(r2.endpoints.items.httpStatus, null);
    assert.equal(r2.endpoints.items.entries.length, 1, 'throttled 保留缓存条目');
  } finally {
    globalThis.fetch = origFetch;
    resetAihotScheduler();
  }
});
