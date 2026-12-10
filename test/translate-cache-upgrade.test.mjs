// Cache upgrade guard (third review, F17).
//
// The number guard got stricter in zh.6, but the cache key still carried only the
// prompt version — so a wrong translation written by the old, looser guard was read
// back as "ok" without ever meeting the new rule. These tests pin the two halves of
// the fix: the key carries the quality version, and a file from the old format is
// discarded instead of trusted.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { TranslationCache, cacheKey } from '../lib/translate/cache.mjs';
import { TranslationService } from '../lib/translate/service.mjs';
import { PROMPT_VERSION, QUALITY_VERSION, numbersPreserved } from '../lib/translate/prompt.mjs';
import { visibleItems } from '../dashboard/visible.mjs';

const SOURCE = 'Budget $3bn and aid $3m';
const BAD_ZH = '预算30亿美元，援助30亿美元';

// The key scheme used up to v2.0.0-zh.6 — reproduced verbatim so the test fails if
// someone quietly reverts the cache key.
function legacyKey({ text, model, promptVersion = PROMPT_VERSION }) {
  const normalised = String(text || '').replace(/\s+/g, ' ').trim();
  return createHash('sha1')
    .update(`${promptVersion}\u0000${model}\u0000${normalised}`)
    .digest('hex');
}

function fixture(headline) {
  return {
    meta: { timestamp: '2026-11-13T00:00:00.000Z', sourcesOk: 1, sourcesQueried: 1 },
    newsFeed: [{ headline, headlineFull: headline, source: 'TEST', type: 'rss' }],
    tg: { urgent: [], topPosts: [] },
    who: [],
  };
}

class RecordingEngine {
  constructor() {
    this.provider = 'fake';
    this.model = 'fake-model';
    this.enabled = true;
    this.calls = [];
  }
  async translateBatch(texts) {
    this.calls.push(...texts);
    return { ok: true, lines: texts.map(() => '预算30亿美元，援助300万美元'), ms: 1, usage: {} };
  }
}

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'crucix-cache-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('cache key carries the quality rule version', () => {
  it('changes when the acceptance rules change', () => {
    const base = { text: SOURCE, model: 'm' };
    const current = cacheKey(base);
    const older = cacheKey({ ...base, qualityVersion: 'zh-numbers-1' });
    assert.notEqual(current, older, 'a rule change must retire the old key');
  });

  it('is stable for the same inputs', () => {
    assert.equal(cacheKey({ text: SOURCE, model: 'm' }), cacheKey({ text: SOURCE, model: 'm' }));
  });

  it('no longer equals the zh.6 key scheme', () => {
    assert.notEqual(cacheKey({ text: SOURCE, model: 'm' }), legacyKey({ text: SOURCE, model: 'm' }));
  });
});

describe('upgrading a pre-zh.7 cache file', () => {
  it('does not serve an entry the new guard rejects', async () => {
    // Reproduce exactly what the review did: a v1 file holding the wrong translation
    // under the old key. The pure guard rejects it…
    assert.equal(numbersPreserved(SOURCE, BAD_ZH), false);

    // …and after loading that file the service must not consider itself warm.
    const file = join(dir, 'translations.json');
    writeFileSync(file, JSON.stringify({
      version: 1,
      promptVersion: PROMPT_VERSION,
      entries: { [legacyKey({ text: SOURCE, model: 'fake-model' })]: { zh: BAD_ZH, at: 1 } },
    }));

    const cache = new TranslationCache(file);
    assert.equal(cache.size, 0, 'a v1 file must be dropped, not migrated blind');

    const engine = new RecordingEngine();
    const service = new TranslationService({
      config: { batchSize: 4, concurrency: 1, maxItems: 40 },
      engine,
      cache,
      broadcast: () => {},
      log: () => {},
      language: 'zh',
    });

    const data = fixture(SOURCE);
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.cached, 0, 'the old entry must not count as a cache hit');
    assert.equal(summary.translated, 1);
    assert.equal(engine.calls.length, 1, 'the engine has to be asked again');
    assert.equal(data.newsFeed[0].headlineZh, '预算30亿美元，援助300万美元');
  });

  it('keeps a file written by the current version', () => {
    const file = join(dir, 'translations.json');
    const key = cacheKey({ text: SOURCE, model: 'fake-model' });
    writeFileSync(file, JSON.stringify({
      version: 2,
      promptVersion: PROMPT_VERSION,
      qualityVersion: QUALITY_VERSION,
      entries: { [key]: { zh: '预算30亿美元，援助300万美元', at: 1 } },
    }));

    const cache = new TranslationCache(file);
    assert.equal(cache.size, 1);
    assert.equal(cache.get(key), '预算30亿美元，援助300万美元');
  });

  it('writes the quality version back so the next load has it', () => {
    const file = join(dir, 'translations.json');
    const cache = new TranslationCache(file);
    cache.set(cacheKey({ text: SOURCE, model: 'm' }), '译文');
    cache.save();

    const reloaded = new TranslationCache(file);
    assert.equal(reloaded.size, 1);
  });
});

describe('the visible set is what the cache warms', () => {
  it('resolves the same text the ticker shows', () => {
    const items = visibleItems(fixture(SOURCE), { maxItems: 40 });
    assert.equal(items.length, 1);
    assert.equal(cacheKey({ text: items[0].text, model: 'fake-model' }),
      cacheKey({ text: SOURCE, model: 'fake-model' }));
  });
});
