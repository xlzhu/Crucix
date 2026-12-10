import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { TranslationService } from '../lib/translate/service.mjs';
import { cacheKey } from '../lib/translate/cache.mjs';
import { visibleItems, orderOsint } from '../dashboard/visible.mjs';

function fixture() {
  const newsFeed = Array.from({ length: 25 }, (_, i) => ({
    headline: `Headline ${i}`,
    headlineFull: `Headline ${i} full sentence`,
    source: 'BBC',
    type: 'rss',
  }));
  return {
    meta: { timestamp: '2026-11-01T00:00:00.000Z', sourcesOk: 28, sourcesQueried: 29 },
    newsFeed,
    tg: {
      urgent: [
        { text: 'Urgent A', textFull: 'Urgent A full', date: '2026-11-01T03:00:00.000Z' },
        { text: 'Urgent B', textFull: 'Urgent B full', date: '2026-11-01T01:00:00.000Z' },
      ],
      topPosts: [{ text: 'Top C', textFull: 'Top C full', date: '2026-11-01T02:00:00.000Z' }],
    },
    who: [{ title: 'Outbreak D', titleFull: 'Outbreak D full' }],
  };
}

class FakeEngine {
  constructor({ fail = false, enabled = true } = {}) {
    this.provider = 'fake';
    this.model = 'fake-model';
    this.enabled = enabled;
    this.calls = [];
    this.fail = fail;
  }

  async translateBatch(texts) {
    this.calls.push(texts);
    if (this.fail) return { ok: false, lines: [], reason: 'api error', ms: 5 };
    return { ok: true, lines: texts.map((t) => `译:${t}`), ms: 5, usage: {} };
  }
}

class FakeCache {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); this.hits = 0; this.misses = 0; this.saved = 0; }
  get(key) { return this.map.has(key) ? (this.hits++, this.map.get(key)) : (this.misses++, null); }
  set(key, zh) { this.map.set(key, zh); }
  save() { this.saved += 1; return true; }
  get stats() { return { size: this.map.size, hits: this.hits, misses: this.misses, hitRate: 0 }; }
}

function makeService({ engine, cache, language = 'zh', config = {} } = {}) {
  const events = [];
  const service = new TranslationService({
    config: { batchSize: 4, concurrency: 2, maxItems: 40, ...config },
    engine: engine || new FakeEngine(),
    cache: cache || new FakeCache(),
    broadcast: (payload) => events.push(payload),
    log: () => {},
    language,
  });
  return { service, events };
}

describe('visible selection', () => {
  it('matches what the dashboard renders: 20 ticker, 15 osint, 4 who', () => {
    const items = visibleItems(fixture(), { maxItems: 100 });
    const kinds = items.map((i) => i.kind);
    assert.equal(kinds.filter((k) => k === 'news').length, 20);
    assert.equal(kinds.filter((k) => k === 'tgU' || k === 'tgT').length, 3);
    assert.equal(kinds.filter((k) => k === 'who').length, 1);
  });

  it('orders OSINT by date desc, like the browser', () => {
    const tg = fixture().tg;
    const order = orderOsint(tg).map((o) => `${o.kind}:${o.index}`);
    assert.deepEqual(order, ['tgU:0', 'tgT:0', 'tgU:1']);
  });

  it('prefers the full text when translating', () => {
    const items = visibleItems(fixture());
    const first = items.find((i) => i.kind === 'news');
    assert.equal(first.text, 'Headline 0 full sentence');
    assert.equal(first.target, 'headlineZh');
    assert.equal(items.find((i) => i.kind === 'tgU').target, 'textZh');
    assert.equal(items.find((i) => i.kind === 'who').target, 'titleZh');
  });

  it('falls back to the display text for payloads produced before the full-text fields', () => {
    const data = { newsFeed: [{ headline: 'Only display text' }] };
    const [item] = visibleItems(data);
    assert.equal(item.text, 'Only display text');
  });
});

describe('translation service', () => {
  it('does nothing in a non-zh interface', async () => {
    const engine = new FakeEngine();
    const { service, events } = makeService({ engine, language: 'en' });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });
    assert.equal(summary.status, 'off');
    assert.equal(summary.reason, 'locale-not-zh');
    assert.equal(engine.calls.length, 0);
    assert.equal(events.length, 0);
    assert.ok(data.newsFeed.every((n) => n.headlineZh === undefined));
  });

  it('reports off when the engine is not configured', async () => {
    const { service } = makeService({ engine: new FakeEngine({ enabled: false }) });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });
    assert.equal(summary.status, 'off');
    assert.equal(summary.reason, 'engine-not-configured');
  });

  it('writes translations onto the items and broadcasts them per batch', async () => {
    const engine = new FakeEngine();
    const { service, events } = makeService({ engine });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.status, 'ok');
    assert.equal(summary.translated, 24);
    assert.equal(data.newsFeed[0].headlineZh, '译:Headline 0 full sentence');
    assert.equal(data.newsFeed[0].translationStatus, 'ok');
    assert.equal(data.tg.urgent[0].textZh, '译:Urgent A full');
    assert.equal(data.who[0].titleZh, '译:Outbreak D full');

    assert.equal(engine.calls.length, Math.ceil(24 / 4));
    const allBroadcast = events.flatMap((e) => e.items);
    assert.equal(allBroadcast.length, 24);
    assert.ok(events.every((e) => e.type === 'translations' && e.roundId === data.meta.timestamp));
  });

  it('serves cached entries without touching the model', async () => {
    const data = fixture();
    const seed = {};
    // Prime the cache for the first visible item only.
    const first = visibleItems(data)[0];
    const { cacheKey } = await import('../lib/translate/cache.mjs');
    seed[cacheKey({ text: first.text, model: 'fake-model' })] = '缓存译文';

    const engine = new FakeEngine();
    const { service, events } = makeService({ engine, cache: new FakeCache(seed) });
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.cached, 1);
    assert.equal(data.newsFeed[0].headlineZh, '缓存译文');
    assert.equal(data.newsFeed[0].translationCached, true);
    // The cached item is broadcast first, before any model call completes.
    assert.equal(events[0].items[0].id, first.id);
  });

  it('marks failures as fallback and still reports partial success', async () => {
    const engine = new FakeEngine({ fail: true });
    const { service } = makeService({ engine });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.status, 'failed');
    assert.equal(summary.failed, 24);
    assert.equal(data.newsFeed[0].translationStatus, 'fallback');
    assert.equal(data.newsFeed[0].headlineZh, undefined);
  });

  it('skips source text that is already Chinese', async () => {
    const engine = new FakeEngine();
    const { service } = makeService({ engine });
    const data = fixture();
    data.newsFeed[0].headlineFull = '乌克兰称俄军发射了 1940 架无人机';
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.items, 24);
    assert.equal(data.newsFeed[0].translationStatus, 'source');
    assert.equal(data.newsFeed[0].headlineZh, undefined);
  });

  it('does no work at all when the round is already stale', async () => {
    const engine = new FakeEngine();
    const { service, events } = makeService({ engine });
    const data = fixture();
    const summary = await service.run(data, {
      roundId: data.meta.timestamp,
      isCurrent: () => false,
    });

    assert.equal(engine.calls.length, 0);
    assert.equal(summary.translated, 0);
    assert.equal(events.length, 0);
    assert.equal(data.newsFeed[0].headlineZh, undefined);
  });

  it('drops a batch that finishes after a newer round landed', async () => {
    const engine = new FakeEngine();
    // The round is replaced while the model is still generating, which is exactly
    // when a stale batch would otherwise overwrite the new payload's fields.
    let replaced = false;
    const generate = engine.translateBatch.bind(engine);
    engine.translateBatch = async (texts) => {
      const result = await generate(texts);
      replaced = true;
      return result;
    };

    const { service, events } = makeService({ engine });
    const data = fixture();
    const summary = await service.run(data, {
      roundId: data.meta.timestamp,
      isCurrent: () => !replaced,
    });

    // With concurrency 2 two batches are already in flight when the round flips,
    // so the count is not the point — that nothing from them lands is.
    assert.ok(engine.calls.length >= 1);
    assert.equal(summary.translated, 0);
    assert.equal(events.length, 0);
    assert.equal(data.newsFeed[0].headlineZh, undefined);
  });

  it('never writes translation state into meta (it is referenced by the archive)', async () => {
    const { service } = makeService({});
    const data = fixture();
    const before = JSON.stringify(data.meta);
    await service.run(data, { roundId: data.meta.timestamp });
    assert.equal(JSON.stringify(data.meta), before);
    assert.ok(data.translation);
    assert.equal(data.translation.status, 'ok');
  });

  it('skips the round when the engine is unreachable', async () => {
    const engine = new FakeEngine();
    engine.preflight = async () => false;
    const { service, events } = makeService({ engine });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.status, 'engine-unreachable');
    assert.equal(engine.calls.length, 0);
    assert.equal(summary.translated, 0);
    // Every visible item is reported as left-in-English, so the cards can show the
    // "原" badge instead of silently looking like untranslated text.
    assert.ok(summary.skipped > 0);
    assert.ok(events.length >= 1);
    assert.ok(events.flatMap((e) => e.items).every((i) => i.status === 'fallback'));
  });

  // F14 — the probe used to run before the cache was read, so a brief engine outage
  // threw away translations that were already on disk.
  it('keeps cached translations when the engine is offline', async () => {
    const engine = new FakeEngine();
    engine.preflight = async () => false;
    const cache = new FakeCache({
      [cacheKey({ text: 'Headline 0 full sentence', model: 'fake-model' })]: '标题零',
    });
    const { service } = makeService({ engine, cache });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.status, 'engine-unreachable');
    assert.equal(summary.cached, 1);
    assert.equal(data.newsFeed[0].headlineZh, '标题零');
    assert.equal(data.newsFeed[0].translationCached, true);
  });

  it('does not probe the engine when everything is already cached', async () => {
    const engine = new FakeEngine();
    let probed = 0;
    engine.preflight = async () => { probed += 1; return true; };
    const seed = {};
    for (const item of visibleItems(fixture(), { maxItems: 40 })) {
      seed[cacheKey({ text: item.text.slice(0, 400), model: 'fake-model' })] = '译文';
    }
    const { service } = makeService({ engine, cache: new FakeCache(seed) });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(probed, 0);
    assert.equal(summary.status, 'ok');
    assert.equal(summary.translated, 0);
    assert.ok(summary.cached > 0);
  });

  it('stops issuing batches after the first timeout', async () => {
    const engine = new FakeEngine();
    engine.preflight = async () => true;
    let calls = 0;
    engine.translateBatch = async () => {
      calls += 1;
      return { ok: false, lines: [], reason: 'timeout', ms: 5 };
    };
    const { service } = makeService({ engine, config: { batchSize: 4, concurrency: 1 } });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(calls, 1, 'only the first batch should reach the model');
    assert.equal(summary.status, 'failed');
    assert.ok(summary.failed > 0);
  });

  it('bisects a batch that fails to parse instead of resending it whole', async () => {
    const engine = new FakeEngine();
    engine.preflight = async () => true;
    engine.translateBatch = async (texts) => (texts.length > 1
      ? { ok: false, lines: [], reason: 'missing line 2 of 3', ms: 5 }
      : { ok: true, lines: [`译:${texts[0]}`], ms: 5 });

    const { service } = makeService({ engine, config: { batchSize: 4, concurrency: 1 } });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });

    assert.equal(summary.translated, 24);
    assert.equal(summary.failed, 0);
    // 6 batches, each split down to singletons: 1 + 2 + 4 requests per batch.
    assert.equal(summary.requests, 42);
    assert.equal(data.newsFeed[0].headlineZh, '译:Headline 0 full sentence');
  });

  it('honours maxItems so a huge feed cannot stall a sweep', async () => {
    const engine = new FakeEngine();
    const { service } = makeService({ engine, config: { maxItems: 5 } });
    const data = fixture();
    const summary = await service.run(data, { roundId: data.meta.timestamp });
    assert.equal(summary.items, 5);
    assert.equal(engine.calls.flat().length, 5);
  });
});
