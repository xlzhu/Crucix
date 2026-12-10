// FRED — Federal Reserve Economic Data
// 840,000+ time series. Free API key required.
// Key indicators: yield curve, CPI, unemployment, money supply, GDP, fed funds rate

import { daysAgo } from '../utils/fetch.mjs';
import { fetch as httpFetch, Agent } from 'undici';

const BASE = 'https://api.stlouisfed.org/fred';

// FRED serves all series over a single HTTP/2 connection. Using the shared
// global fetch in a 29-source parallel sweep put ~42 streams (20 requests +
// retries) on that connection and tripped ERR_HTTP2_STREAM_ERROR, so every
// request silently failed. A dedicated keep-alive agent gives FRED its own
// HTTP/1.1 connection pool, isolated from other sources; a bounded worker pool
// caps in-flight requests. Together these keep the connection healthy.
const fredAgent = new Agent({ keepAliveTimeout: 10000 });
export const MAX_CONCURRENCY = 4;

// Key series IDs for macro intelligence
const KEY_SERIES = {
  // Yield curve & rates
  DFF: 'Fed Funds Rate',
  DGS2: '2-Year Treasury Yield',
  DGS10: '10-Year Treasury Yield',
  DGS30: '30-Year Treasury Yield',
  T10Y2Y: '10Y-2Y Spread (Yield Curve)',
  T10Y3M: '10Y-3M Spread',
  // Inflation
  CPIAUCSL: 'CPI All Items',
  CPILFESL: 'Core CPI (ex Food & Energy)',
  PCEPI: 'PCE Price Index',
  MICH: 'Michigan Inflation Expectations',
  // Labor
  UNRATE: 'Unemployment Rate',
  PAYEMS: 'Nonfarm Payrolls',
  ICSA: 'Initial Jobless Claims',
  // Money & credit
  M2SL: 'M2 Money Supply',
  WALCL: 'Fed Balance Sheet Total Assets',
  // Fear gauges
  VIXCLS: 'VIX (Fear Index)',
  BAMLH0A0HYM2: 'High Yield Spread (Credit Stress)',
  // Commodities via FRED. GOLDAMGBD228NLBM (London Fix) was removed:
  // FRED retired the series and now returns HTTP 400 "series does not exist".
  DCOILWTICO: 'WTI Crude Oil',
  // Housing
  MORTGAGE30US: '30-Year Mortgage Rate',
  // Global
  DTWEXBGS: 'USD Trade Weighted Index',
};

export const SERIES_IDS = Object.keys(KEY_SERIES);

// Get latest value for a series, using FRED's dedicated HTTP/1.1 connection
// pool. Returns an object with `error` on failure so the caller can record it.
export async function getSeriesLatest(seriesId, apiKey) {
  const params = new URLSearchParams({
    series_id: seriesId,
    api_key: apiKey,
    file_type: 'json',
    sort_order: 'desc',
    limit: '5',
    observation_start: daysAgo(90),
  });
  try {
    const res = await httpFetch(`${BASE}/series/observations?${params}`, {
      dispatcher: fredAgent,
      headers: { 'User-Agent': 'Crucix/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return await res.json();
  } catch (e) {
    return { error: e?.cause?.code || e?.message || String(e) };
  }
}

// Run `worker` over `items` with at most `limit` tasks in flight at once.
// Result order matches input order.
export async function mapWithConcurrency(items, limit, worker) {
  const size = Math.max(1, Math.min(limit, items.length));
  const results = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: size }, runner));
  return results;
}

// Briefing — pull all key indicators
export async function briefing(apiKey, deps = {}) {
  if (!apiKey) {
    return {
      source: 'FRED',
      error: 'No FRED API key. Get one free at https://fred.stlouisfed.org/docs/api/api_key.html',
      hint: 'Set FRED_API_KEY environment variable',
    };
  }

  const fetcher = deps.fetcher || getSeriesLatest;
  const concurrency = deps.concurrency || MAX_CONCURRENCY;
  const entries = Object.entries(KEY_SERIES);
  const errors = [];
  const results = await mapWithConcurrency(entries, concurrency, async ([id, label]) => {
    const data = await fetcher(id, apiKey);
    if (data?.error) {
      errors.push({ id, error: String(data.error).slice(0, 200) });
      return { id, label, value: null, date: null, recent: [] };
    }
    const obs = data?.observations;
    if (!obs?.length) return { id, label, value: null, date: null, recent: [] };
    const latest = obs.find(o => o.value !== '.');
    const validObs = obs.filter(o => o.value !== '.');
    return {
      id,
      label,
      value: latest ? parseFloat(latest.value) : null,
      date: latest?.date || null,
      recent: validObs.slice(0, 5).map(o => parseFloat(o.value)),
    };
  });

  // Compute derived signals
  const get = (id) => results.find(r => r.id === id)?.value;
  const yieldCurve10y2y = get('T10Y2Y');
  const yieldCurve10y3m = get('T10Y3M');
  const vix = get('VIXCLS');
  const hySpread = get('BAMLH0A0HYM2');

  const signals = [];
  if (yieldCurve10y2y !== null && yieldCurve10y2y < 0) signals.push('YIELD CURVE INVERTED (10Y-2Y) — recession signal');
  if (yieldCurve10y3m !== null && yieldCurve10y3m < 0) signals.push('YIELD CURVE INVERTED (10Y-3M) — stronger recession signal');
  if (vix !== null && vix > 30) signals.push(`VIX ELEVATED at ${vix} — high fear/volatility`);
  if (vix !== null && vix > 40) signals.push(`VIX EXTREME at ${vix} — crisis-level fear`);
  if (hySpread !== null && hySpread > 5) signals.push(`HIGH YIELD SPREAD WIDE at ${hySpread}% — credit stress`);

  return {
    source: 'FRED',
    timestamp: new Date().toISOString(),
    indicators: results.filter(r => r.value !== null),
    signals,
    ...(errors.length ? { errors } : {}),
  };
}

if (process.argv[1]?.endsWith('fred.mjs')) {
  const data = await briefing(process.env.FRED_API_KEY);
  console.log(JSON.stringify(data, null, 2));
}
