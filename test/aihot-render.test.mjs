import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { classifyAihotUrl } from '../lib/aihot/url.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');

// Extract the real inline functions under test from the shipped single-file HTML.
function between(startMark, endMark) {
  const a = HTML.indexOf(startMark);
  const b = HTML.indexOf(endMark, a);
  assert.ok(a > 0 && b > a, `markers not found: ${startMark}`);
  return HTML.slice(a, b);
}
const urlFn = between('function classifyAihotUrl(raw){', 'function cut(v,n){');
const panelFns = between('// === AIHOT independent panel (A5) ===', 'function renderLower(){');

function makeCtx(D, lang = 'zh') {
  const L = JSON.parse(readFileSync(join(ROOT, `locales/${lang}.json`), 'utf8'));
  // Fixed clock so absolute expiresAt checks are deterministic (NOW < 13:00Z deadline).
  const FixedDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
  };
  const ctx = {
    console, Date: FixedDate, Intl, URL, Number, String, Array, JSON, Math,
    D, L, LANG: lang,
    t(keyPath, fallback) {
      const keys = keyPath.split('.'); let v = L;
      for (const k of keys) { if (v && typeof v === 'object' && k in v) v = v[k]; else return fallback || keyPath; }
      return typeof v === 'string' ? v : (fallback || keyPath);
    },
    escHtml(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); },
  };
  vm.createContext(ctx);
  vm.runInContext(urlFn + '\n' + panelFns, ctx);
  return ctx;
}

const NOW = Date.parse('2026-11-21T11:00:00.000Z');
function aihotView(over = {}) {
  return {
    enabled: true, contractVersion: 1, overall: 'ok', maxStaleMs: 10800000,
    endpoints: {
      items: {
        status: 'ok', visible: true, expiresAt: '2026-11-21T13:00:00.000Z',
        lastVerifiedAt: '2026-11-21T10:00:00.000Z', entries: [{
          title: '<img src=x onerror=alert(1)> AIHOT-SENTINEL', categoryKey: 'paper', category: 'paper',
          sourceName: 'Src<&>', publishedAt: '2026-11-21T09:00:00.000Z', discoveredAt: '2026-11-21T09:30:00.000Z',
          originalTitle: 'Original <b>Title</b>',
          urlAihot: { url: 'https://aihot.news/items/i1', role: 'self' },
          urlOriginal: { url: 'https://example.com/a', role: 'external' },
        }], page: null, notice: null, attribution: null,
      },
      hot: {
        status: 'throttled', visible: true, expiresAt: '2026-11-21T13:00:00.000Z',
        lastVerifiedAt: '2026-11-21T10:00:00.000Z', entries: [{
          rank: 1, title: '热点一', sourceName: 'X', sourceNames: ['A', 'B'],
          sourceCount: 7, participantCount: 52, latestAt: '2026-11-21T07:46:48.000Z',
          urlAihot: { url: 'https://aihot.news/items/h1', role: 'self' },
          urlStory: { url: 'https://aihot.news/story/u1', role: 'story' },
        }], hotTotal: 10, notice: null,
      },
    },
    ...over,
  };
}

test('A5-R-01 未启用完全隐藏：无 aihot 时返回空串、零占位', () => {
  const ctx = makeCtx({ meta: {}, news: [] });
  assert.equal(ctx.renderAihotPanel(), '');
  const ctx2 = makeCtx({ aihot: { enabled: false } });
  assert.equal(ctx2.renderAihotPanel(), '');
});

test('A5-R-02 有数据时渲染精选/热点、端点状态行与数据来源', () => {
  const ctx = makeCtx({ aihot: aihotView() });
  const html = ctx.renderAihotPanel();
  assert.match(html, /data-aihot-panel="1"/);
  assert.match(html, /data-aihot-status="items"/);
  assert.match(html, /data-aihot-status="hot"/);
  assert.match(html, /AIHOT-SENTINEL/);
  assert.match(html, /数据来源：AIHOT/);
  assert.ok(html.includes('AI 资讯'));
});

test('A5-R-03 不可信文本全部转义，无 HTML 注入', () => {
  const ctx = makeCtx({ aihot: aihotView() });
  const html = ctx.renderAihotPanel();
  assert.ok(!html.includes('<img src=x'), '原始 <img> 不得出现');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.ok(!html.includes('<b>Title</b>'));
  assert.match(html, /Src&lt;&amp;&gt;/, '来源名也需转义');
});

test('A5-R-04 throttled 用中性态样式（P2-2），非警告', () => {
  const ctx = makeCtx({ aihot: aihotView() });
  const html = ctx.renderAihotPanel();
  // hot 端点 status=throttled → 中性态 is-neutral，不是 is-bad
  const m = html.match(/data-aihot-status="hot"[^>]*class="?|class="ahs is-neutral" data-aihot-status="hot"/);
  assert.match(html, /class="ahs is-neutral" data-aihot-status="hot"/, 'throttled 应为 is-neutral');
  void m;
});

test('A5-R-05 过期本地判定：expiresAt 已过则隐藏正文', () => {
  const view = aihotView();
  view.endpoints.items.expiresAt = '2026-11-21T10:30:00.000Z'; // 早于 NOW
  view.endpoints.items.visible = false;
  const ctx = makeCtx({ aihot: view });
  const html = ctx.renderAihotPanel();
  assert.equal(aihotLocalVisibleViaCtx(ctx, view.endpoints.items), false);
  assert.ok(!html.includes('AIHOT-SENTINEL'), '过期条目正文不得渲染');
  assert.match(html, /数据已过期/);
});
function aihotLocalVisibleViaCtx(ctx, ep) { return ctx.aihotLocalVisible(ep); }

test('A5-R-06 expiresAt 为 null 一律不展示', () => {
  const ctx = makeCtx({ aihot: aihotView() });
  assert.equal(ctx.aihotLocalVisible({ expiresAt: null, visible: true }), false);
});

test('A5-R-07 publishedAt 为空显示“发布时间未知”，不顶替 discoveredAt', () => {
  const view = aihotView();
  view.endpoints.items.entries[0].publishedAt = null;
  const ctx = makeCtx({ aihot: view });
  const html = ctx.renderAihotPanel();
  assert.match(html, /发布时间未知/);
  void ctx;
});

test('A5-R-08 前后端 URL 判定一致（P1-3）：同一组恶意 URL', () => {
  const ctx = makeCtx({ aihot: aihotView() });
  const cases = [
    'javascript:alert(1)', 'data:text/html,x', 'blob:https://aihot.news/x',
    'https://aihot.news.evil.com/x', 'https://evil.com/?u=aihot.news',
    'https://user:pass@aihot.news/x', '//aihot.news/x', 'http://aihot.news/x',
    'https://aihot.news/items/abc', 'https://aihot.news/story/u1', 'https://example.com/a',
  ];
  for (const u of cases) {
    const server = classifyAihotUrl(u).role;
    const client = ctx.classifyAihotUrl(u).role;
    assert.equal(client, server, `前后端角色不一致: ${u}`);
  }
});

test('A5-R-09 英文界面：中文原文保留 + 英文原标题辅助行', () => {
  const ctx = makeCtx({ aihot: aihotView() }, 'en');
  const html = ctx.renderAihotPanel();
  assert.match(html, /AIHOT-SENTINEL/, '英文界面仍展示中文正文');
  assert.match(html, /Original &lt;b&gt;Title&lt;\/b&gt;/, '英文原标题作为辅助行');
});

test('A5-R-10 中文界面热点指标/时间/外链无硬编码英文，合法空列表不误报过期', () => {
  const view = aihotView();
  view.endpoints.items.entries = [];
  view.endpoints.items.visible = true;
  const ctx = makeCtx({ aihot: view }, 'zh');
  const html = ctx.renderAihotPanel();
  assert.ok(!html.includes('sourceCount:'), '中文界面不得直接输出英文键 sourceCount');
  assert.ok(!html.includes('participantCount:'), '中文界面不得直接输出英文键 participantCount');
  assert.match(html, /来源数: 7/);
  assert.match(html, /参与数: 52/);
  assert.match(html, /最新一条时间:/);
  assert.match(html, /暂无条目/, '合法 200 空列表应显示暂无条目');
  assert.ok(!html.includes('数据已过期'), '合法 200 空列表不得误显数据已过期');
});

test('A5-R-11 端到端渲染：真实 scheduler -> collectAihot -> buildAihotDisplay -> renderAihotPanel', async () => {
  const { createAihotScheduler } = await import('../lib/aihot/scheduler.mjs');
  const { collectAihot } = await import('../lib/aihot/collect.mjs');
  const { buildAihotDisplay } = await import('../lib/aihot/display.mjs');
  const sched = createAihotScheduler({
    now: () => NOW,
    request: async (url) => {
      const isHot = url.includes('/hot-topics');
      const body = isHot
        ? { schemaVersion: 1, count: 1, items: [{ rank: 1, title: 'AIHOT-SENTINEL-HOT', sourceCount: 3, latestAt: '2026-11-21T09:00:00Z', links: { aihot: 'https://aihot.news/items/h1', story: 'https://aihot.news/story/s1' } }] }
        : { schemaVersion: 1, items: [{ id: '1', title: 'AIHOT-SENTINEL-ITEM', summary: '中文摘要测试', score: 9, source: { name: '测试源' }, publishedAt: '2026-11-21T09:00:00Z', links: { aihot: 'https://aihot.news/items/1', original: 'https://example.invalid/a' } }], page: { count: 1, hasMore: false } };
      return { status: 200, category: 'ok', ok: true, body: JSON.stringify(body), headers: { get: () => 'W/"e1"' } };
    },
  });
  const collected = await collectAihot({ scheduler: sched, now: () => NOW, config: { maxStaleMs: 180 * 60_000 } });
  const display = buildAihotDisplay(collected, NOW);
  const ctx = makeCtx({ aihot: display }, 'zh');
  const html = ctx.renderAihotPanel();
  assert.match(html, /AIHOT-SENTINEL-ITEM/);
  assert.match(html, /AIHOT-SENTINEL-HOT/);
  assert.match(html, /中文摘要测试/);
  assert.match(html, />原文<\/a>/);
  assert.match(html, />专题<\/a>/);
  assert.ok(!html.includes('数据已过期'));
});
