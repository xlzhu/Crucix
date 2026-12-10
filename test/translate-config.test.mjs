// F13 — configuration bounds.
//
// `parseInt('-1') || 8` keeps -1, and the batch loop in service.mjs then walks
// backwards forever on the main thread: the sweep, SSE and the dashboard all stop
// responding while memory grows. The value is now refused when the service is built.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { TranslationService } from '../lib/translate/service.mjs';
import { TranslationEngine } from '../lib/translate/engine.mjs';
import {
  TranslationConfigError,
  positiveInt,
  normalizeServiceOptions,
  assertTranslationConfig,
} from '../lib/translate/options.mjs';

class StubEngine {
  constructor() {
    this.provider = 'stub';
    this.model = 'stub-model';
    this.enabled = true;
    this.calls = [];
  }
  async translateBatch(texts) {
    this.calls.push(texts);
    return { ok: true, lines: texts.map((t) => `译:${t}`), ms: 1, usage: {} };
  }
}

const build = (config) => new TranslationService({
  config, engine: new StubEngine(), cache: null, language: 'zh',
});

describe('translation config bounds', () => {
  it('refuses a negative batch size instead of looping forever', () => {
    assert.throws(() => build({ batchSize: -1 }), (err) => {
      assert.equal(err.name, 'TranslationConfigError');
      assert.match(err.message, /TRANSLATION_BATCH_SIZE/);
      assert.match(err.message, /between 1 and 32/);
      return true;
    });
  });

  it('refuses zero, fractions, words and out-of-range values', () => {
    assert.throws(() => build({ batchSize: 0 }), TranslationConfigError);
    assert.throws(() => build({ batchSize: 1.5 }), TranslationConfigError);
    assert.throws(() => build({ batchSize: 'eight' }), TranslationConfigError);
    assert.throws(() => build({ batchSize: 4096 }), TranslationConfigError);
    assert.throws(() => build({ concurrency: -2 }), /TRANSLATION_CONCURRENCY/);
    assert.throws(() => build({ maxItems: 0 }), /TRANSLATION_MAX_ITEMS/);
    assert.throws(() => build({ budgetMs: -5 }), /TRANSLATION_BUDGET_MS/);
  });

  it('keeps the documented defaults when a knob is simply absent', () => {
    const opts = normalizeServiceOptions({});
    assert.deepEqual(opts, { batchSize: 8, concurrency: 1, maxItems: 40, budgetMs: 480000 });
    assert.equal(positiveInt('batchSize', ''), 8);
    assert.equal(positiveInt('batchSize', ' 4 '), 4);
  });

  it('validates the engine knobs too', () => {
    assert.throws(
      () => new TranslationEngine({ provider: 'openai-compatible', model: 'm', timeoutMs: -1 }),
      /TRANSLATION_TIMEOUT_MS/,
    );
    assert.throws(
      () => new TranslationEngine({ provider: 'openai-compatible', model: 'm', maxTokens: 0 }),
      /TRANSLATION_MAX_TOKENS/,
    );
    const engine = new TranslationEngine({ provider: 'openai-compatible', model: 'm' });
    assert.equal(engine.timeoutMs, 90000);
  });

  it('accepts the shipped config object', () => {
    assert.equal(assertTranslationConfig({ batchSize: 8, concurrency: 1, maxItems: 40, budgetMs: 480000 }), true);
  });

  it('translates every item with a batch size of 1 (the loop terminates)', async () => {
    const service = build({ batchSize: 1, concurrency: 1 });
    const data = {
      meta: { timestamp: '2026-11-13T00:00:00.000Z' },
      newsFeed: ['One', 'Two', 'Three'].map((t) => ({ headline: t, headlineFull: t })),
    };
    const summary = await service.run(data, { roundId: 'r1' });
    assert.equal(summary.translated, 3);
    assert.equal(summary.requests, 3);
    assert.deepEqual(data.newsFeed.map((n) => n.headlineZh), ['译:One', '译:Two', '译:Three']);
  });
});
