// F04 / F05 / F15 — round accounting and duplicate text.
//
// Three separate gaps used to hide behind a green summary:
//   - the same sentence in two panels was sent to the model twice (F15);
//   - a round that ran out of budget reported `ok` while half the cards stayed
//     English (F04);
//   - a failed batch never told the browser, so the "原" badge never appeared (F05).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { TranslationService } from '../lib/translate/service.mjs';
import { cacheKey } from '../lib/translate/cache.mjs';

const SAME = 'Same sentence about the port attack';

function data(overrides = {}) {
  return {
    meta: { timestamp: '2026-11-13T00:00:00.000Z' },
    newsFeed: [{ headline: SAME, headlineFull: SAME }],
    tg: {
      urgent: [{ text: SAME, textFull: SAME, date: '2026-11-13T00:00:00.000Z' }],
      topPosts: [],
    },
    who: [],
    ...overrides,
  };
}

class Engine {
  constructor({ fail = null, delayMs = 0 } = {}) {
    this.provider = 'stub';
    this.model = 'stub-model';
    this.enabled = true;
    this.calls = [];
    this.fail = fail;
    this.delayMs = delayMs;
  }

  async translateBatch(texts) {
    this.calls.push([...texts]);
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.fail) return { ok: false, lines: [], reason: this.fail, ms: 1 };
    return { ok: true, lines: texts.map((t) => `译:${t}`), ms: 1, usage: {} };
  }
}

class Cache {
  constructor() { this.map = new Map(); this.hits = 0; this.misses = 0; }
  get(k) { if (this.map.has(k)) { this.hits += 1; return this.map.get(k); } this.misses += 1; return null; }
  set(k, v) { this.map.set(k, v); }
  save() { return true; }
  get stats() { return { size: this.map.size, hits: this.hits, misses: this.misses, hitRate: 0 }; }
}

function service(config = {}, engine = new Engine(), cache = new Cache()) {
  const events = [];
  const svc = new TranslationService({
    config: { batchSize: 4, concurrency: 1, maxItems: 40, ...config },
    engine,
    cache,
    broadcast: (payload) => events.push(payload),
    log: () => {},
    language: 'zh',
  });
  return { svc, events, engine, cache };
}

describe('translation round accounting', () => {
  it('sends identical text once and fans the result out to every card', async () => {
    const { svc, events, engine, cache } = service();
    const payload = data();

    const summary = await svc.run(payload, { roundId: 'r1' });

    assert.equal(engine.calls.length, 1, 'one request for two identical strings');
    assert.deepEqual(engine.calls[0], [SAME]);
    assert.equal(summary.translated, 2, 'both cards count as translated');
    assert.equal(summary.requests, 1);
    assert.equal(cache.map.size, 1);
    assert.equal(payload.newsFeed[0].headlineZh, `译:${SAME}`);
    assert.equal(payload.tg.urgent[0].textZh, `译:${SAME}`);

    const ids = events.filter((e) => e.type === 'translations').flatMap((e) => e.items.map((i) => i.id));
    assert.deepEqual(ids.sort(), ['news:0', 'tgU:0']);
  });

  it('reuses a cached key for a duplicate that was already translated this round', async () => {
    const cache = new Cache();
    cache.map.set(cacheKey({ text: SAME, model: 'stub-model' }), '缓存译文');
    const { svc, engine } = service({}, new Engine(), cache);
    const payload = data();

    const summary = await svc.run(payload, { roundId: 'r2' });

    assert.equal(engine.calls.length, 0);
    assert.equal(summary.cached, 2);
    assert.equal(payload.newsFeed[0].headlineZh, '缓存译文');
    assert.equal(payload.tg.urgent[0].textZh, '缓存译文');
  });

  it('reports skipped items instead of a clean ok when the budget runs out', async () => {
    const newsFeed = Array.from({ length: 4 }, (_, i) => ({
      headline: `Headline number ${i}`,
      headlineFull: `Headline number ${i}`,
    }));
    const engine = new Engine({ delayMs: 150 });
    const { svc } = service({ batchSize: 1, budgetMs: 100 }, engine);
    const payload = data({ newsFeed, tg: { urgent: [], topPosts: [] } });

    const summary = await svc.run(payload, { roundId: 'r3' });

    assert.equal(summary.translated, 1, 'only the first batch fit in the budget');
    assert.equal(summary.skipped, 3);
    assert.equal(summary.status, 'partial', 'a half-translated round is not "ok"');
    const untouched = newsFeed.filter((n) => n.translationSkipped);
    assert.equal(untouched.length, 3);
    for (const item of untouched) {
      assert.equal(item.translationStatus, 'fallback');
      assert.equal(item.headlineZh, undefined);
    }
  });

  it('broadcasts failures so the card can show the "原" badge', async () => {
    const engine = new Engine({ fail: 'api error' });
    const { svc, events } = service({ batchSize: 1 }, engine);
    const payload = data();

    const summary = await svc.run(payload, { roundId: 'r4' });

    assert.equal(summary.status, 'failed');
    assert.equal(summary.failed, 2);
    const fallbacks = events
      .filter((e) => e.type === 'translations')
      .flatMap((e) => e.items)
      .filter((i) => i.status === 'fallback');
    assert.deepEqual(fallbacks.map((i) => i.id).sort(), ['news:0', 'tgU:0']);
    assert.equal(payload.newsFeed[0].translationStatus, 'fallback');
  });

  it('marks the rest as skipped when the engine times out mid-round', async () => {
    const newsFeed = Array.from({ length: 3 }, (_, i) => ({
      headline: `Timeout story ${i}`,
      headlineFull: `Timeout story ${i}`,
    }));
    const engine = new Engine({ fail: 'timeout' });
    const { svc } = service({ batchSize: 1 }, engine);
    const payload = data({ newsFeed, tg: { urgent: [], topPosts: [] } });

    const summary = await svc.run(payload, { roundId: 'r5' });

    assert.equal(summary.requests, 1, 'no further requests after a timeout');
    assert.equal(summary.failed, 1);
    assert.equal(summary.skipped, 2);
    assert.equal(summary.status, 'failed', 'nothing was translated, so the round failed');
    // Every visible card ends up in a definite state: nothing is left undefined.
    assert.ok(newsFeed.every((n) => n.translationStatus));
  });
});
