// Source health reporting — the "SOURCES ok/total" pill must be explainable
//
// The pill shows a ratio only, which reads as if sources had been skipped. These
// tests guard the plumbing that carries failure detail to the browser and the
// tooltip that spells it out.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const read = (p) => readFileSync(join(ROOT, p), 'utf-8');
const html = read('dashboard/public/jarvis.html');
const loading = read('dashboard/public/loading.html');
const zh = JSON.parse(read('locales/zh.json'));

// Minimal t(): dot-path lookup; the tooltip function does its own {param} substitution.
function t(keyPath, fallback) {
  let value = zh;
  for (const key of keyPath.split('.')) {
    if (value && typeof value === 'object' && key in value) value = value[key];
    else return fallback ?? keyPath;
  }
  return typeof value === 'string' ? value : (fallback ?? keyPath);
}

// Pull the tooltip builder out of the dashboard and run it against a stubbed D.
function sourcesTooltip(meta) {
  const start = html.indexOf('function sourcesTooltip(){');
  assert.notEqual(start, -1, 'sourcesTooltip() not found in jarvis.html');
  const end = html.indexOf('function renderTopbar()', start);
  assert.notEqual(end, -1, 'renderTopbar() marker not found after sourcesTooltip()');
  const src = html.slice(start, end).trim();
  const sandbox = { D: { meta }, t, console };
  return vm.runInNewContext(`${src}\nsourcesTooltip();`, sandbox);
}

describe('source count registry', () => {
  it('exports a SOURCE_COUNT that matches the runSource() calls per sweep', async () => {
    const mod = await import('../apis/briefing.mjs');
    const source = read('apis/briefing.mjs');
    // Only count invocations inside the sweep array, not the runSource definition.
    const calls = source.match(/runSource\('/g) || [];
    assert.equal(mod.SOURCE_COUNT, calls.length,
      `SOURCE_COUNT (${mod.SOURCE_COUNT}) drifted from runSource() calls (${calls.length})`);
  });

  it('injects the registry count into every page for the loading text', () => {
    const server = read('server.mjs');
    assert.match(server, /__CRUCIX_SOURCE_COUNT__/);
    assert.match(server, /import \{[^}]*SOURCE_COUNT[^}]*\} from '\.\/apis\/briefing\.mjs'/);
  });

  it('does not hardcode a source count in the loading page', () => {
    assert.doesNotMatch(loading, /CONNECTING 25 OSINT SOURCES/);
    assert.match(loading, /loading\.connecting/);
    assert.match(loading, /\{count\}/);
  });
});

describe('failed source detail reaches the dashboard', () => {
  it('adds failedSources to meta without dropping the sweep fields', () => {
    const inject = read('dashboard/inject.mjs');
    assert.match(inject, /\.\.\.data\.crucix/);
    assert.match(inject, /failedSources:/);
    // Names, durations and reasons must all survive the trip.
    assert.match(inject, /name:\s*e\.name/);
    assert.match(inject, /data\.timing\?\.\[e\.name\]\?\.ms/);
  });

  it('renders the ratio pill with a tooltip and a degraded state', () => {
    assert.match(html, /class="meta-pill sources-pill[^"]*"/);
    assert.match(html, /title="\$\{srcTip\}"/);
    assert.match(html, /is-degraded/);
  });
});

describe('tooltip wording', () => {
  it('lists each failed source with a localised timeout reason', () => {
    const tip = sourcesTooltip({
      sourcesQueried: 29,
      sourcesOk: 27,
      sourcesFailed: 2,
      failedSources: [
        { name: 'GDELT', ms: 30009, error: 'Source GDELT timed out after 30s' },
        { name: 'OFAC', ms: 30002, error: 'Source OFAC timed out after 30s' },
      ],
    });
    const lines = tip.split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /29/);
    assert.match(lines[0], /2/);
    assert.match(lines[1], /GDELT/);
    assert.match(lines[1], /超时 30 秒/);
    assert.match(lines[2], /OFAC/);
  });

  it('reports full coverage without listing anything', () => {
    const tip = sourcesTooltip({
      sourcesQueried: 29, sourcesOk: 29, sourcesFailed: 0, failedSources: [],
    });
    assert.equal(tip, '全部 29 个数据源均正常返回');
    assert.ok(!tip.includes('•'));
  });

  it('falls back to the raw reason when the failure is not a timeout', () => {
    const tip = sourcesTooltip({
      sourcesQueried: 29,
      sourcesOk: 28,
      sourcesFailed: 1,
      failedSources: [{ name: 'FRED', ms: 1200, error: 'HTTP 503: upstream down' }],
    });
    assert.match(tip, /FRED — HTTP 503: upstream down/);
  });

  it('spells out upstream throttling instead of showing the raw 429 body', () => {
    // GDELT answers 429 with a paragraph of HTML-adjacent advice; the tooltip
    // should say "rate limited" rather than truncate that at 80 chars.
    const tip = sourcesTooltip({
      sourcesQueried: 29,
      sourcesOk: 28,
      sourcesFailed: 1,
      failedSources: [{
        name: 'GDELT',
        ms: 13200,
        error: 'GDELT rate limited (HTTP 429) — upstream allows 1 request per 5s per IP',
      }],
    });
    assert.equal(tip.split('\n')[1], '• GDELT — 上游限流（HTTP 429）');
  });

  it('localises transport failures instead of leaking undici codes', () => {
    const tip = sourcesTooltip({
      sourcesQueried: 29,
      sourcesOk: 28,
      sourcesFailed: 1,
      failedSources: [{
        name: 'GDELT',
        ms: 10476,
        error: 'GDELT request failed — fetch failed (UND_ERR_CONNECT_TIMEOUT)',
      }],
    });
    assert.equal(tip.split('\n')[1], '• GDELT — 连接不到上游（网络超时）');
  });

  it('handles older payloads that predate the failedSources field', () => {
    assert.equal(sourcesTooltip({ sourcesQueried: 0, sourcesOk: 0 }), '');
    assert.equal(sourcesTooltip({ sourcesQueried: 29, sourcesOk: 29 }), '全部 29 个数据源均正常返回');
  });
});
