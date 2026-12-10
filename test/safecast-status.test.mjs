// Safecast status semantics (third review, F18).
//
// The old briefing mapped any non-array response to `measurements = []`, which became
// "0 readings, anomaly: false" for every site, resolved normally, and was booked by
// runSource as `status: ok`. The panel then printed "ALL SITES NORMAL" from
// `[false, false, …].every(...)`. An outage must not read as an all-clear.
//
// These tests drive the real briefing()/runSource() with a stubbed global fetch —
// no network, no real Safecast call.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

import { briefing as safecast } from '../apis/sources/safecast.mjs';
import { runSource } from '../apis/briefing.mjs';
import { buildNuke, buildMarkets } from '../dashboard/inject.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SITES = 6; // keep in sync with NUCLEAR_SITES in safecast.mjs

let realFetch;
let behaviour;

/** behaviour(url, callIndex) -> {status, body} */
function installFetch() {
  globalThis.fetch = async (url, opts) => {
    const plan = behaviour(String(url), 0);
    const body = typeof plan.body === 'string' ? plan.body : JSON.stringify(plan.body);
    return {
      ok: plan.status >= 200 && plan.status < 300,
      status: plan.status,
      headers: { get: () => 'application/json' },
      text: async () => body,
      json: async () => JSON.parse(body),
    };
  };
}

before(() => { realFetch = globalThis.fetch; installFetch(); });
after(() => { globalThis.fetch = realFetch; });

describe('when every Safecast request fails', () => {
  it('rejects instead of returning six "normal" sites', async () => {
    behaviour = () => ({ status: 503, body: 'service unavailable' });

    await assert.rejects(
      () => safecast(),
      /Safecast returned no usable readings for any of 6 sites/,
    );
  });

  it('is booked as a failed source by runSource', async () => {
    behaviour = () => ({ status: 503, body: 'service unavailable' });

    const result = await runSource('Safecast', safecast);
    assert.equal(result.status, 'error');
    assert.match(result.error, /no usable readings/);
  });
});

describe('when only some sites answer', () => {
  it('reports coverage instead of claiming every site is normal', async () => {
    // Answer by the coordinates in the query string so the retry of a failing site
    // does not accidentally get a success on the second attempt.
    behaviour = (url) => {
      const answering = /latitude=51\.39|latitude=28\.83/.test(url); // Chernobyl, Bushehr
      return answering
        ? { status: 200, body: [{ value: 42, captured_at: '2026-11-13T00:00:00Z' }, { value: 44 }] }
        : { status: 503, body: 'upstream down' };
    };

    const data = await safecast();
    assert.equal(data.coverage.total, SITES);
    assert.equal(data.coverage.withData, 2);
    assert.equal(data.coverage.unavailable, 4);
    assert.equal(data.coverage.complete, false);

    const normal = data.sites.filter(s => s.status === 'ok');
    assert.equal(normal.length, 2);
    assert.ok(normal.every(s => s.avgCPM === 43));

    const down = data.sites.filter(s => s.status === 'unavailable');
    assert.equal(down.length, 4);
    assert.ok(down.every(s => /HTTP 503/.test(s.error)));

    // The whole point: no unconditional all-clear.
    assert.ok(!data.signals.some(s => /All monitored nuclear sites within normal/.test(s)));
    assert.match(data.signals[0], /Only 2 of 6 nuclear sites returned readings/);
  });

  it('separates "no recent readings" from "request failed"', async () => {
    behaviour = (url) =>
      /latitude=51\.39/.test(url)
        ? { status: 200, body: [] }                       // request fine, nothing there
        : { status: 200, body: [{ value: 30 }] };

    const data = await safecast();
    const chernobyl = data.sites.find(s => s.key === 'chernobyl');
    assert.equal(chernobyl.status, 'no-data');
    assert.equal(chernobyl.recentReadings, 0);
    assert.equal(chernobyl.error, null);
    assert.equal(data.coverage.noData, 1);
    assert.equal(data.coverage.complete, false);
    assert.match(data.signals[0], /1 without recent data/);
  });
});

describe('when every site answers normally', () => {
  it('is the only case that produces the all-clear signal', async () => {
    behaviour = () => ({ status: 200, body: [{ value: 55 }, { value: 61 }] });

    const data = await safecast();
    assert.equal(data.coverage.withData, SITES);
    assert.equal(data.coverage.complete, true);
    assert.deepEqual(data.signals, ['All monitored nuclear sites within normal radiation levels']);
  });

  it('still flags a genuine anomaly and says how wide the check was', async () => {
    behaviour = (url) =>
      /latitude=47\.51/.test(url)                          // Zaporizhzhia
        ? { status: 200, body: [{ value: 900 }] }
        : { status: 503, body: 'upstream down' };

    const data = await safecast();
    assert.match(data.signals[0], /ELEVATED RADIATION at Zaporizhzhia/);
    assert.match(data.signals[1], /covered 1 of 6 sites/);
  });
});

describe('synthesis keeps the distinction', () => {
  it('carries per-site status, error and coverage to the browser', () => {
    const { nuke, nukeMeta } = buildNuke({
      sites: [
        { site: 'A', key: 'zaporizhzhia', recentReadings: 10, avgCPM: 40, anomaly: false, status: 'ok', error: null },
        { site: 'B', key: 'bushehr', recentReadings: 0, avgCPM: null, anomaly: false, status: 'unavailable', error: 'HTTP 503: x' },
      ],
      signals: ['Only 1 of 2 nuclear sites returned readings'],
    });

    assert.equal(nuke.length, 2);
    assert.equal(nuke[1].status, 'unavailable');
    assert.equal(nuke[1].error, 'HTTP 503: x');
    assert.equal(nukeMeta.withData, 1);
    assert.equal(nukeMeta.complete, false);
  });

  it('does not mark a payload with no sites as complete', () => {
    const { nuke, nukeMeta } = buildNuke({ error: 'timed out' });
    assert.equal(nuke.length, 0);
    assert.equal(nukeMeta.complete, false, '[].every(...) would have said true');
    assert.equal(nukeMeta.error, 'timed out');
  });
});

describe('markets keep the upstream failure reason (F06)', () => {
  it('passes `error` through for indexes, rates, commodities and crypto', () => {
    const markets = buildMarkets({
      indexes: [{ symbol: '^GSPC', error: 'HTTP 429: Too Many Requests' }],
      rates: [{ symbol: 'TLT', error: 'no price' }],
      commodities: [{ symbol: 'GC=F', price: 2400, change: 5, changePct: 0.2, history: [] }],
      crypto: [{ symbol: 'BTC-USD', error: 'no result' }],
      quotes: {},
      summary: { timestamp: '2026-11-13T00:00:00Z' },
    });

    assert.equal(markets.indexes[0].error, 'HTTP 429: Too Many Requests');
    assert.equal(markets.rates[0].error, 'no price');
    assert.equal(markets.crypto[0].error, 'no result');
    assert.equal(markets.commodities[0].error, null);
    assert.equal(markets.unavailable, 3);
  });
});

describe('the nuclear panel cannot print an all-clear from silence', () => {
  const html = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');
  const zh = JSON.parse(readFileSync(join(ROOT, 'locales/zh.json'), 'utf8'));
  const en = JSON.parse(readFileSync(join(ROOT, 'locales/en.json'), 'utf8'));

  it('no longer derives the banner from `[].every(...)`', () => {
    assert.doesNotMatch(html, /D\.nuke\.every\(s=>!s\.anom\)/);
    assert.match(html, /nukeWithData===0\?'unavailable'/);
  });

  it('has a label for the empty and partial cases', () => {
    assert.match(html, /nuclear\.sourceUnavailable/);
    assert.match(html, /nuclear\.partialCoverage/);
    for (const key of ['partialCoverage', 'sourceUnavailable']) {
      assert.equal(typeof zh.nuclear[key], 'string', `zh.nuclear.${key} missing`);
      assert.equal(typeof en.nuclear[key], 'string', `en.nuclear.${key} missing`);
      assert.notEqual(zh.nuclear[key], en.nuclear[key], `nuclear.${key} is untranslated`);
    }
  });

  it('shows the upstream reason on a site that failed', () => {
    assert.match(html, /s\.error\?` title="\$\{escHtml\(s\.error\)\}"/);
  });
});
