// GDELT — Global Database of Events, Language, and Tone
// No auth required. Updates every 15 minutes. Monitors news in 100+ languages.
// DOC 2.0 API: full-text search across last 3 months of global news
// GEO 2.0 API: geolocation mapping of events

import { safeFetch } from '../utils/fetch.mjs';

const BASE = 'https://api.gdeltproject.org/api/v2';

// GDELT throttles by egress IP and refuses with HTTP 429 ("one request every
// 5 seconds"). The refused reply itself takes 10–15 s to arrive, so the default
// retry in safeFetch doubles that wait and, together with the 5.5 s gap before
// the geo call, burns the whole 30 s source budget — the sweep then reports a
// timeout and hides the real cause. One attempt, no retry: the caller decides
// what a 429 means. The 15 s cap keeps a hung connection from becoming the
// slowest source in the sweep (the observed replies land at 10–15 s).
const REQUEST_OPTS = { retries: 0, timeout: 15000 };

// safeFetch reports non-2xx as "HTTP <status>: <body>".
const RATE_LIMIT_RE = /\bHTTP 429\b/;

// Some GDELT edges answer 200 with the throttle notice as the body. That is not
// JSON, so safeFetch hands it back as { rawText } and the source used to look
// healthy while contributing zero articles.
const RATE_LIMIT_TEXT_RE = /limit requests to one every 5 seconds/i;

export const RATE_LIMIT_MESSAGE =
  'GDELT rate limited (HTTP 429) — upstream allows 1 request per 5s per IP';

/** True when a safeFetch() result was refused by GDELT's per-IP throttle. */
export function isRateLimited(result) {
  const error = typeof result?.error === 'string' ? result.error : '';
  const raw = typeof result?.rawText === 'string' ? result.rawText : '';
  return RATE_LIMIT_RE.test(error)
    || RATE_LIMIT_TEXT_RE.test(error)
    || RATE_LIMIT_TEXT_RE.test(raw);
}

/**
 * GDELT rejects bare OR chains with HTTP 200 + "Queries containing OR'd terms
 * must be surrounded by ()." — which safeFetch cannot parse, so the source used
 * to report zero articles while looking healthy. Wrap the group here so callers
 * can keep writing plain keyword lists.
 */
export function orGroup(query) {
  const q = String(query ?? '').trim();
  if (!q || !/\sOR\s/.test(q)) return q;
  return /^\(.*\)$/.test(q) ? q : `(${q})`;
}

// Search recent global events/articles by keyword
export async function searchEvents(query = '', opts = {}) {
  const {
    mode = 'ArtList',       // ArtList, TimelineVol, TimelineVolInfo, TimelineTone, TimelineLang, TimelineSourceCountry
    maxRecords = 75,
    timespan = '24h',       // e.g. "24h", "7d", "3m"
    format = 'json',
    sortBy = 'DateDesc',    // DateDesc, DateAsc, ToneDesc, ToneAsc
  } = opts;

  // If no query, use broad geopolitical terms
  const q = orGroup(query || 'conflict OR crisis OR military OR sanctions OR war OR economy');
  const params = new URLSearchParams({
    query: q,
    mode,
    maxrecords: String(maxRecords),
    timespan,
    format,
    sort: sortBy,
  });

  return safeFetch(`${BASE}/doc/doc?${params}`, REQUEST_OPTS);
}

// Get tone/sentiment timeline for a topic
export async function toneTrend(query, timespan = '7d') {
  const params = new URLSearchParams({
    query,
    mode: 'TimelineTone',
    timespan,
    format: 'json',
  });
  return safeFetch(`${BASE}/doc/doc?${params}`, REQUEST_OPTS);
}

// Get volume timeline for a topic (how much coverage)
export async function volumeTrend(query, timespan = '7d') {
  const params = new URLSearchParams({
    query,
    mode: 'TimelineVol',
    timespan,
    format: 'json',
  });
  return safeFetch(`${BASE}/doc/doc?${params}`, REQUEST_OPTS);
}

// GEO API — geographic event mapping
export async function geoEvents(query = '', opts = {}) {
  const {
    mode = 'PointData',
    timespan = '24h',
    format = 'GeoJSON',
    maxPoints = 500,
  } = opts;

  const q = orGroup(query || 'conflict OR military OR protest OR explosion');
  const params = new URLSearchParams({
    query: q,
    mode,
    timespan,
    format,
    maxpoints: String(maxPoints),
  });

  return safeFetch(`${BASE}/geo/geo?${params}`, REQUEST_OPTS);
}

// Compact article for briefing
function compactArticle(a) {
  return {
    title: a.title,
    url: a.url,
    date: a.seendate,
    domain: a.domain,
    language: a.language,
    country: a.sourcecountry,
  };
}

// GDELT rate limit: 1 request per 5 seconds
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

// Briefing mode — get top global events summary (sequential due to rate limit).
// The injectable deps keep the rate-limit short-circuit testable without network.
export async function briefing({ search = searchEvents, geo = geoEvents, sleep = delay } = {}) {
  // Single broad query to stay within rate limits
  const all = await search(
    'conflict OR military OR economy OR crisis OR war OR sanctions OR tariff OR strike OR outbreak',
    { maxRecords: 50, timespan: '24h' }
  );

  // A refused first request means the next one is refused too. Stop before the
  // 5.5 s gap and the geo call instead of running out the 30 s source budget;
  // runSource() turns this throw into a failedSources entry with the real cause.
  if (isRateLimited(all)) throw new Error(RATE_LIMIT_MESSAGE);

  // Anything that is not an article list means the source has nothing to
  // contribute: report it instead of counting an empty source as healthy.
  if (all?.error) throw new Error(`GDELT request failed — ${all.error}`);
  if (!Array.isArray(all?.articles)) {
    const body = String(all?.rawText || '').slice(0, 120);
    throw new Error(`GDELT returned no article list${body ? ` — ${body}` : ''}`);
  }

  const articles = all.articles.map(compactArticle);

  // Categorize by keyword matching in titles
  const categorize = (keywords) => articles.filter(a =>
    keywords.some(k => a.title?.toLowerCase().includes(k))
  );

  // Geo events — get mapped event locations (separate API, respects rate limit)
  await sleep(5500);
  let geoPoints = [];
  try {
    const geoData = await geo('conflict OR military OR protest OR crisis', { maxPoints: 30, timespan: '24h' });
    geoPoints = (geoData?.features || []).filter(f => f.geometry?.coordinates).map(f => ({
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
      name: f.properties?.name || f.properties?.html || '',
      count: f.properties?.count || 1,
      type: f.properties?.type || 'event',
    }));
  } catch (e) { /* geo endpoint optional — don't break briefing */ }

  return {
    source: 'GDELT',
    timestamp: new Date().toISOString(),
    totalArticles: articles.length,
    allArticles: articles,
    geoPoints,
    conflicts: categorize(['military', 'conflict', 'war', 'strike', 'missile', 'attack', 'bomb', 'troops']),
    economy: categorize(['economy', 'recession', 'inflation', 'market', 'sanctions', 'tariff', 'trade', 'gdp']),
    health: categorize(['pandemic', 'outbreak', 'epidemic', 'disease', 'virus', 'health']),
    crisis: categorize(['crisis', 'disaster', 'emergency', 'refugee', 'famine']),
  };
}

// Run standalone
if (process.argv[1]?.endsWith('gdelt.mjs')) {
  try {
    const data = await briefing();
    console.log(JSON.stringify(data, null, 2));
  } catch (e) {
    // A refused request is a diagnosis, not a crash: print it as structured output.
    console.log(JSON.stringify({ source: 'GDELT', error: e.message }, null, 2));
    process.exitCode = 1;
  }
}
