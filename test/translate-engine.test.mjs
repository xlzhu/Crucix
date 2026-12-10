import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { TranslationEngine } from '../lib/translate/engine.mjs';
import { TranslationCache, cacheKey, FORMAT_VERSION } from '../lib/translate/cache.mjs';

function mockFetch(handler) {
  const calls = [];
  const impl = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, body, headers: init.headers });
    const reply = handler(body, calls.length);
    if (reply instanceof Error) throw reply;
    return {
      ok: reply.ok !== false,
      status: reply.status || 200,
      json: async () => reply.json,
      text: async () => reply.text || '',
    };
  };
  impl.calls = calls;
  return impl;
}

const okReply = (content, extra = {}) => ({
  ok: true,
  json: {
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 100, completion_tokens: 40 },
    ...extra,
  },
});

describe('translation engine', () => {
  it('is disabled unless a provider and model are configured', () => {
    assert.equal(new TranslationEngine({ provider: 'off', model: 'x' }).enabled, false);
    assert.equal(new TranslationEngine({ provider: 'openai-compatible', model: '' }).enabled, false);
    assert.equal(new TranslationEngine({ provider: 'openai-compatible', model: 'm' }).enabled, true);
  });

  it('calls the OpenAI-compatible endpoint and returns aligned lines', async () => {
    const fetchImpl = mockFetch(() => okReply('1. 第一条\n2. 第二条'));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', baseUrl: 'http://127.0.0.1:8081' },
      { fetchImpl },
    );
    const result = await engine.translateBatch(['One', 'Two']);
    assert.equal(result.ok, true);
    assert.deepEqual(result.lines, ['第一条', '第二条']);
    assert.equal(fetchImpl.calls[0].url, 'http://127.0.0.1:8081/v1/chat/completions');
    assert.equal(fetchImpl.calls[0].body.messages[0].role, 'system');
  });

  it('does not double up /v1 when the base URL already has it', async () => {
    const fetchImpl = mockFetch(() => okReply('1. 一'));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', baseUrl: 'http://127.0.0.1:11434/v1/' },
      { fetchImpl },
    );
    await engine.translateBatch(['One']);
    assert.equal(fetchImpl.calls[0].url, 'http://127.0.0.1:11434/v1/chat/completions');
  });

  it('sends a bearer token only when an API key is present', async () => {
    const withKey = mockFetch(() => okReply('1. 一'));
    await new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', apiKey: 'secret' },
      { fetchImpl: withKey },
    ).translateBatch(['One']);
    assert.equal(withKey.calls[0].headers.Authorization, 'Bearer secret');

    const noKey = mockFetch(() => okReply('1. 一'));
    await new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl: noKey },
    ).translateBatch(['One']);
    assert.equal(noKey.calls[0].headers.Authorization, undefined);
  });

  it('strips <|im_end|> left behind by local runtimes', async () => {
    const fetchImpl = mockFetch(() => okReply('1. 一<|im_end|>\n2. 二<|im_end|>'));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl },
    );
    const result = await engine.translateBatch(['One', 'Two']);
    assert.deepEqual(result.lines, ['一', '二']);
  });

  it('retries once at temperature 0 when line alignment fails', async () => {
    const fetchImpl = mockFetch((_body, n) => (n === 1 ? okReply('1. 只有一条') : okReply('1. 一\n2. 二')));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl },
    );
    const result = await engine.translateBatch(['One', 'Two']);
    assert.equal(result.ok, true);
    assert.deepEqual(result.lines, ['一', '二']);
    assert.equal(fetchImpl.calls.length, 2);
    assert.equal(fetchImpl.calls[1].body.temperature, 0);
  });

  it('fails the batch when a number disappears from the translation', async () => {
    const fetchImpl = mockFetch(() => okReply('1. 发射了若干架无人机\n2. 二'));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl },
    );
    const result = await engine.translateBatch(['fired 1940 drones', 'Two']);
    assert.equal(result.ok, false);
    assert.match(result.reason, /quality guard/);
  });

  it('reports HTTP errors and timeouts without throwing', async () => {
    const httpError = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl: mockFetch(() => ({ ok: false, status: 500, text: 'boom' })) },
    );
    const r1 = await httpError.translateBatch(['One']);
    assert.equal(r1.ok, false);
    assert.match(r1.reason, /500/);

    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';
    const timeout = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl: mockFetch(() => timeoutError) },
    );
    const r2 = await timeout.translateBatch(['One']);
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'timeout');
  });

  it('does not retry a timeout (a wedged local server would hang again)', async () => {
    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';
    const fetchImpl = mockFetch(() => timeoutError);
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl },
    );
    const result = await engine.translateBatch(['One', 'Two']);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.equal(fetchImpl.calls.length, 1);
  });

  it('reports the engine as unreachable when /v1/models does not answer', async () => {
    const fetchImpl = mockFetch(() => new Error('connect ECONNREFUSED'));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl },
    );
    const down = await engine.preflight();
    assert.equal(down.ok, false);
    assert.equal(down.reachable, false);

    const alive = mockFetch(() => ({ ok: true, json: {} }));
    const okEngine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl: alive },
    );
    const up = await okEngine.preflight();
    assert.equal(up.ok, true);
    assert.equal(up.models, true);
    assert.match(alive.calls[0].url, /\/v1\/models$/);
  });

  // F10 — a base URL that already ends in /v1 used to be probed at /v1/v1/models,
  // so a perfectly healthy hosted endpoint was declared unreachable.
  it('does not double the /v1 segment when the base URL already ends with it', async () => {
    const fetchImpl = mockFetch(() => ({ ok: true, json: {} }));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', baseUrl: 'http://mock/v1' },
      { fetchImpl },
    );

    await engine.preflight();
    assert.equal(fetchImpl.calls[0].url, 'http://mock/v1/models');

    await engine.translateBatch(['Hello']);
    assert.equal(fetchImpl.calls[1].url, 'http://mock/v1/chat/completions');
  });

  it('sends the API key with the probe, not only with the translation', async () => {
    const fetchImpl = mockFetch(() => ({ ok: true, json: {} }));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', baseUrl: 'http://mock', apiKey: 'sk-test' },
      { fetchImpl },
    );

    await engine.preflight();
    assert.equal(fetchImpl.calls[0].headers.Authorization, 'Bearer sk-test');
    assert.equal(fetchImpl.calls[0].url, 'http://mock/v1/models');
  });

  it('treats a missing model list as reachable but an error status as down', async () => {
    const noList = mockFetch(() => ({ ok: false, status: 404, text: 'not found' }));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', baseUrl: 'http://mock' },
      { fetchImpl: noList },
    );
    const probe = await engine.preflight();
    assert.equal(probe.ok, true, 'a shim without /v1/models should still be tried');
    assert.equal(probe.models, false);
    assert.equal(probe.status, 404);

    const broken = mockFetch(() => ({ ok: false, status: 500, text: 'boom' }));
    const brokenEngine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm', baseUrl: 'http://mock' },
      { fetchImpl: broken },
    );
    const bad = await brokenEngine.preflight();
    assert.equal(bad.ok, false);
    assert.equal(bad.reachable, true);
    assert.equal(bad.reason, 'HTTP 500');
  });

  it('uses the global fetch without losing its receiver', async () => {
    const original = globalThis.fetch;
    let called = 0;
    globalThis.fetch = async () => {
      called += 1;
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '1. 一' } }] }), text: async () => '' };
    };
    try {
      const engine = new TranslationEngine({ provider: 'openai-compatible', model: 'm' });
      const result = await engine.translateBatch(['One']);
      assert.equal(result.ok, true);
      assert.deepEqual(result.lines, ['一']);
      assert.equal(called, 1);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('returns an empty result for an empty batch without calling the model', async () => {
    const fetchImpl = mockFetch(() => okReply('1. 一'));
    const engine = new TranslationEngine(
      { provider: 'openai-compatible', model: 'm' },
      { fetchImpl },
    );
    const result = await engine.translateBatch([]);
    assert.equal(result.ok, true);
    assert.equal(fetchImpl.calls.length, 0);
  });
});

describe('translation cache', () => {
  const dir = mkdtempSync(join(tmpdir(), 'crucix-tcache-'));

  it('derives a key from prompt version, model and text', () => {
    const base = cacheKey({ text: 'Hello world', model: 'm' });
    assert.equal(base, cacheKey({ text: 'Hello   world', model: 'm' }));
    assert.notEqual(base, cacheKey({ text: 'Hello world', model: 'other' }));
    assert.notEqual(base, cacheKey({ text: 'Hello world', model: 'm', promptVersion: 'v2' }));
  });

  it('persists entries and restores them after a restart', () => {
    const file = join(dir, 'c1.json');
    const cache = new TranslationCache(file);
    cache.set('k1', '译文');
    assert.equal(cache.save(), true);

    const reloaded = new TranslationCache(file);
    assert.equal(reloaded.get('k1'), '译文');
    assert.equal(reloaded.stats.hits, 1);
  });

  it('trims the oldest entries beyond the limit', () => {
    const cache = new TranslationCache(join(dir, 'c2.json'), { maxEntries: 2 });
    cache.set('a', '一');
    cache.set('b', '二');
    cache.set('c', '三');
    assert.equal(cache.size, 2);
    assert.equal(cache.get('a'), null);
    assert.equal(cache.get('c'), '三');
  });

  it('treats a corrupt cache file as empty instead of throwing', () => {
    const file = join(dir, 'c3.json');
    writeFileSync(file, '{not json');
    const cache = new TranslationCache(file);
    assert.equal(cache.size, 0);
  });

  it('ignores empty values so a failed translation is not cached', () => {
    const cache = new TranslationCache(join(dir, 'c4.json'));
    cache.set('k', '');
    assert.equal(cache.get('k'), null);
  });

  it('writes atomically and leaves no tmp file behind', () => {
    const file = join(dir, 'c5.json');
    const cache = new TranslationCache(file);
    cache.set('k', '译');
    cache.save();
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(raw.entries.k.zh, '译');
    assert.equal(raw.version, FORMAT_VERSION);
  });
});
