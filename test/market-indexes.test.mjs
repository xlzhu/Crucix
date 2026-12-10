// T12/T13 — Greater-China indexes in the Macro + Markets panel.
// Covers the Yahoo Finance collector (symbols, change maths, quote provenance)
// and the dashboard formatting rule that decides whether a price carries `$`.

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { collect } from '../apis/sources/yfinance.mjs';

const ROOT = new URL('../', import.meta.url);
const originalFetch = globalThis.fetch;
after(() => { globalThis.fetch = originalFetch; });

// Same timestamps the live probe returned on 2026-11-02.
const SSE_MT = Math.floor(Date.parse('2026-11-02T07:00:14Z') / 1000);
const HSI_MT = Math.floor(Date.parse('2026-11-02T08:08:38Z') / 1000);

function chartPayload({ price, prevClose, currency = 'USD', marketTime = SSE_MT, closes }) {
  const series = closes || [prevClose, price];
  return {
    chart: {
      result: [{
        meta: {
          currency,
          exchangeName: 'TEST',
          regularMarketPrice: price,
          chartPreviousClose: prevClose,
          regularMarketTime: marketTime,
        },
        timestamp: series.map((_, i) => marketTime - (series.length - 1 - i) * 86400),
        indicators: { quote: [{ close: series }] },
      }],
    },
  };
}

const generic = (symbol) => chartPayload({ price: 100, prevClose: 99, marketTime: SSE_MT });

// safeFetch resolves `fetch` at call time, so replacing the global is enough.
function installFetch(map) {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    const symbol = decodeURIComponent(url.pathname.split('/').pop());
    const payload = typeof map === 'function' ? map(symbol) : map[symbol];
    return {
      ok: true,
      status: 200,
      async text() { return JSON.stringify(payload); },
    };
  };
}

test('collect() puts SSE Composite and Hang Seng in the indexes group', async () => {
  installFetch((symbol) => {
    if (symbol === '000001.SS') {
      return chartPayload({
        price: 3638.031, prevClose: 3648.301, currency: 'CNY', marketTime: SSE_MT,
        closes: [3648.301, 3681.47, 3651.43, 3599.02, 3638.031],
      });
    }
    if (symbol === '^HSI') {
      return chartPayload({
        price: 23393.32, prevClose: 23211.81, currency: 'HKD', marketTime: HSI_MT,
        closes: [23211.81, 23393.32],
      });
    }
    return generic(symbol);
  });

  const data = await collect();

  assert.equal(data.summary.totalSymbols, 17, '15 original symbols + 2 new indexes');
  assert.deepEqual(
    data.indexes.map((q) => q.symbol),
    ['^GSPC', '^IXIC', '^DJI', '^RUT', '000001.SS', '^HSI'],
  );

  const sse = data.indexes.find((q) => q.symbol === '000001.SS');
  assert.equal(sse.name, 'SSE Composite');
  assert.equal(sse.price, 3638.03);
  assert.equal(sse.change, -10.27);
  assert.equal(sse.changePct, -0.28);
  assert.equal(sse.currency, 'CNY');
  assert.equal(sse.quoteTime, '2026-11-02T07:00:14.000Z');

  const hsi = data.indexes.find((q) => q.symbol === '^HSI');
  assert.equal(hsi.name, 'Hang Seng');
  assert.equal(hsi.price, 23393.32);
  assert.equal(hsi.change, 181.51);
  assert.equal(hsi.changePct, 0.78);
  assert.equal(hsi.currency, 'HKD');
  assert.equal(hsi.quoteTime, '2026-11-02T08:08:38.000Z');
});

test('the four original indexes and other groups are unchanged', async () => {
  installFetch(generic);
  const data = await collect();

  assert.equal(data.indexes.filter((q) => !q.error).length, 6);
  assert.equal(data.rates.length, 3);
  assert.equal(data.commodities.length, 5);
  assert.equal(data.crypto.length, 2);
  assert.equal(data.volatility.length, 1);
  assert.equal(data.summary.ok, 17);
  assert.equal(data.summary.failed, 0);
});

test('a single failing index does not remove the rest of the group', async () => {
  installFetch((symbol) => (
    symbol === '000001.SS' ? { chart: { result: [] } } : generic(symbol)
  ));

  const data = await collect();
  const sse = data.indexes.find((q) => q.symbol === '000001.SS');

  assert.ok(sse.error, 'the failed symbol is kept with an error marker');
  const healthy = data.indexes.filter((q) => !q.error);
  assert.equal(healthy.length, 5);
  assert.ok(healthy.some((q) => q.symbol === '^HSI'), 'Hang Seng still quotes');
  assert.ok(healthy.some((q) => q.symbol === '^GSPC'), 'S&P 500 still quotes');
});

test('a quote without a usable price reports an error instead of NaN', async () => {
  installFetch((symbol) => (
    symbol === '^HSI'
      ? { chart: { result: [{ meta: { currency: 'HKD' }, indicators: { quote: [{ close: [] }] }, timestamp: [] }] } }
      : generic(symbol)
  ));

  const data = await collect();
  const hsi = data.indexes.find((q) => q.symbol === '^HSI');

  assert.equal(hsi.error, 'no price');
  assert.equal(hsi.price, undefined);
});

test('the market card formats by group, never by a ^ prefix', () => {
  const html = readFileSync(new URL('dashboard/public/jarvis.html', ROOT), 'utf8');

  assert.match(html, /mktCard\(q,'index'\)/, 'index cards are tagged explicitly');
  assert.match(html, /mktCard\(q,'crypto'\)/, 'crypto cards are tagged explicitly');
  assert.match(html, /kind==='index'/, 'the unit is chosen from the group');
  assert.doesNotMatch(html, /q\.symbol\.startsWith\('\^'\)/, 'the ^ prefix heuristic is gone');
  assert.match(html, /metrics\.sseComposite/, 'SSE name is localised');
  assert.match(html, /metrics\.hangSeng/, 'Hang Seng name is localised');
  assert.match(html, /metrics\.quoteAt/, 'quote time is surfaced');
  assert.match(html, /metrics\.staleQuote/, 'stale quotes are labelled');
});

test('both locales define the new market strings', () => {
  for (const lang of ['zh', 'en']) {
    const locale = JSON.parse(readFileSync(new URL(`locales/${lang}.json`, ROOT), 'utf8'));
    for (const key of ['sseComposite', 'hangSeng', 'staleQuote', 'quoteAt']) {
      assert.equal(typeof locale.metrics[key], 'string', `${lang}.metrics.${key}`);
      assert.ok(locale.metrics[key].length > 0, `${lang}.metrics.${key} is not empty`);
    }
  }
});
