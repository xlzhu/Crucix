// GDELT rate-limit short-circuit — regression tests
//
// GDELT refuses requests with HTTP 429 once the egress IP exceeds its quota, and
// the refusal itself takes 10–15 s to arrive. Before this guard the source spent
// its whole 30 s budget (retry + 5.5 s gap + geo call) and the dashboard showed
// "timed out after 30s", which pointed at the local install instead of upstream
// throttling. These tests pin both the classification and the early exit.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { briefing, isRateLimited, orGroup, RATE_LIMIT_MESSAGE } from '../apis/sources/gdelt.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'apis/sources/gdelt.mjs'), 'utf8');

const RATE_LIMITED = {
  error: 'HTTP 429: Please limit requests to one every 5 seconds or contact kalev.leetaru5@gmail.com',
  source: 'https://api.gdeltproject.org/api/v2/doc/doc?query=conflict',
};

const article = (title) => ({ title, url: `https://example.com/${title}`, seendate: '20261113T000000Z' });

describe('GDELT 429 classification', () => {
  it('recognises the throttle reply', () => {
    assert.equal(isRateLimited(RATE_LIMITED), true);
    assert.equal(isRateLimited({ error: 'HTTP 429' }), true);
  });

  it('recognises the throttle notice served with a 200 status', () => {
    // Some edges answer 200 with the notice as a plain-text body; safeFetch then
    // returns { rawText } because it cannot parse it as JSON.
    assert.equal(
      isRateLimited({ rawText: 'Please limit requests to one every 5 seconds or contact …' }),
      true,
    );
  });

  it('does not confuse other failures with throttling', () => {
    assert.equal(isRateLimited({ error: 'HTTP 503: upstream down' }), false);
    assert.equal(isRateLimited({ error: 'The operation was aborted' }), false);
    assert.equal(isRateLimited({ articles: [] }), false);
    assert.equal(isRateLimited({ rawText: '<html><body>oops</body></html>' }), false);
    assert.equal(isRateLimited(null), false);
  });

  it('carries the HTTP status in the message the dashboard shows', () => {
    // The tooltip special-cases /HTTP 429/ to render a localised reason, so the
    // status code has to survive into the thrown message.
    assert.match(RATE_LIMIT_MESSAGE, /HTTP 429/);
  });
});

describe('GDELT query syntax', () => {
  it('wraps bare OR chains, which GDELT rejects with a 200 + error text', () => {
    // Verbatim upstream reply for a bare chain: "Queries containing OR'd terms
    // must be surrounded by ()." — the sweep used to count that as zero articles.
    assert.equal(orGroup('conflict OR military'), '(conflict OR military)');
    assert.equal(orGroup('  conflict OR military  '), '(conflict OR military)');
  });

  it('leaves grouped and single-term queries alone', () => {
    assert.equal(orGroup('(conflict OR military)'), '(conflict OR military)');
    assert.equal(orGroup('conflict'), 'conflict');
    assert.equal(orGroup(''), '');
    assert.equal(orGroup(undefined), '');
  });

  it('routes both request builders through the wrapper', () => {
    assert.match(source, /const q = orGroup\(query \|\| 'conflict OR crisis/);
    assert.match(source, /const q = orGroup\(query \|\| 'conflict OR military OR protest/);
  });
});

describe('briefing() fails fast when throttled', () => {
  it('throws the rate-limit reason instead of waiting for the geo call', async () => {
    let geoCalls = 0;
    let slept = 0;

    await assert.rejects(
      () => briefing({
        search: async () => RATE_LIMITED,
        geo: async () => { geoCalls += 1; return { features: [] }; },
        sleep: async (ms) => { slept += ms; },
      }),
      (err) => {
        assert.match(err.message, /HTTP 429/);
        return true;
      },
    );

    // The 5.5 s gap and the second request are what pushed the source past its
    // 30 s budget — neither may happen once the first call is refused.
    assert.equal(geoCalls, 0, 'geo endpoint must not be called after a 429');
    assert.equal(slept, 0, 'no rate-limit gap should be paid after a 429');
  });

  it('treats a plain-text throttle notice as a throttle, not as healthy emptiness', async () => {
    let geoCalls = 0;
    await assert.rejects(
      () => briefing({
        search: async () => ({ rawText: 'Please limit requests to one every 5 seconds' }),
        geo: async () => { geoCalls += 1; return { features: [] }; },
        sleep: async () => {},
      }),
      /HTTP 429/,
    );
    assert.equal(geoCalls, 0);
  });

  it('keeps the failure reason visible to runSource()', async () => {
    const { runSource } = await import('../apis/briefing.mjs');
    const result = await runSource('GDELT', async () => {
      throw new Error(RATE_LIMIT_MESSAGE);
    });

    assert.equal(result.status, 'error');
    assert.match(result.error, /HTTP 429/);
    assert.ok(result.durationMs < 1000);
  });
});

describe('briefing() reports unusable responses instead of returning empty data', () => {
  it('fails with the upstream error text', async () => {
    await assert.rejects(
      () => briefing({
        search: async () => ({ error: 'HTTP 503: upstream down' }),
        geo: async () => ({}),
        sleep: async () => {},
      }),
      /GDELT request failed — HTTP 503/,
    );
  });

  it('fails when the body is not an article list', async () => {
    // A 200 carrying HTML used to be stored as zero articles and counted as an
    // OK source, so the dashboard silently lost the layer.
    await assert.rejects(
      () => briefing({
        search: async () => ({ rawText: '<html>maintenance</html>' }),
        geo: async () => ({}),
        sleep: async () => {},
      }),
      /returned no article list/,
    );
  });
});

describe('briefing() still degrades gracefully on success paths', () => {
  it('returns categorised articles when only the geo call is throttled', async () => {
    const data = await briefing({
      search: async () => ({
        articles: [
          article('Troops mass near the border'),
          article('Inflation and tariffs hit trade'),
          article('Outbreak spreads in the region'),
        ],
      }),
      geo: async () => RATE_LIMITED,
      sleep: async () => {},
    });

    assert.equal(data.totalArticles, 3);
    assert.deepEqual(data.geoPoints, []);
    assert.equal(data.conflicts.length, 1);
    assert.equal(data.economy.length, 1);
    assert.equal(data.crisis.length, 0);
  });

  it('maps geo features to the payload shape the dashboard renders', async () => {
    const data = await briefing({
      search: async () => ({ articles: [] }),
      geo: async () => ({
        features: [{ geometry: { coordinates: [37.6, 44.7] }, properties: { name: 'Novorossiysk', count: 12 } }],
      }),
      sleep: async () => {},
    });

    assert.deepEqual(data.geoPoints, [
      { lat: 44.7, lon: 37.6, name: 'Novorossiysk', count: 12, type: 'event' },
    ]);
  });
});
