// SSE same-round revision (fourth review, F21).
//
// F19 added ordering by meta.timestamp, but a round's timestamp does not change when
// the translation service mutates its contents. A `/api/data` response that was in
// flight before a translation landed therefore has the *same* round id as the page,
// passes the `<` check, and overwrites the freshly arrived Chinese text with the
// older English snapshot. The first-connection gap has the same shape: the hello says
// "same round", so no resync runs even though the server finished a translation in
// between.
//
// These tests drive the real connectSSE()/applyRound()/resync() from jarvis.html in a
// VM, with a fetch whose response can be held back until the test releases it.

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');

function extractSseBlock() {
  const start = HTML.indexOf('// === SSE: Live Updates from Server ===');
  const end = HTML.indexOf('// === INIT ===');
  assert.ok(start > 0 && end > start, 'SSE block markers moved — update this test');
  return HTML.slice(start, end);
}

class FakeEventSource {
  static instances = [];
  static reset() { FakeEventSource.instances = []; }
  constructor(url) {
    this.url = url;
    this.closed = false;
    this.onmessage = null;
    this.onerror = null;
    FakeEventSource.instances.push(this);
  }
  close() { this.closed = true; }
  emit(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
  drop() { this.onerror?.(new Error('network down')); }
}

const TS = '2026-11-14T01:00:00.000Z';

function round(revision, { translated = false } = {}) {
  return {
    meta: { timestamp: TS, sourcesOk: 28, sourcesQueried: 29 },
    revision,
    newsFeed: [{
      headline: 'Port closed after overnight attack',
      headlineFull: 'Port closed after overnight attack',
      ...(translated ? { headlineZh: '夜间袭击后港口关闭' } : {}),
    }],
  };
}

function makeHarness(initialData) {
  const state = {
    fetches: [],
    responses: [],
    held: [],
    holdFetch: false,
    reinits: 0,
    translations: [],
    timers: [],
  };

  const ctx = {
    D: initialData,
    location: { protocol: 'http:' },
    document: { querySelector: () => null },
    EventSource: FakeEventSource,
    setTimeout: (fn) => { state.timers.push(fn); return state.timers.length; },
    reinit: () => { state.reinits += 1; },
    renderLower: () => {},
    renderRight: () => {},
    t: (_key, fallback) => fallback || _key,
  };
  vm.createContext(ctx);

  ctx.fetch = (url) => {
    state.fetches.push(url);
    return new Promise((resolve) => {
      const deliver = () => {
        const next = state.responses.shift();
        resolve(next
          ? { ok: true, status: 200, json: async () => next }
          : { ok: false, status: 404, json: async () => ({}) });
      };
      if (state.holdFetch) state.held.push(deliver);
      else deliver();
    });
  };
  // A real-enough applyTranslations: it writes into the same object the page renders.
  ctx.applyTranslations = (items) => {
    state.translations.push(...(items || []));
    for (const item of items || []) {
      if (item.id === 'news:0' && ctx.D?.newsFeed?.[0] && item.zh) {
        ctx.D.newsFeed[0].headlineZh = item.zh;
      }
    }
    return (items || []).length > 0;
  };

  vm.runInContext(extractSseBlock(), ctx);
  return { ctx, state };
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

beforeEach(() => { FakeEventSource.reset(); });

describe('F21 · same-round ordering', () => {
  it('a slow GET cannot erase a translation that already arrived over SSE', async () => {
    const { ctx, state } = makeHarness(round(5));
    state.holdFetch = true;
    ctx.connectSSE();
    const es = FakeEventSource.instances[0];

    // The server finished a translation after the page fetched its snapshot, so the
    // handshake advertises a newer revision of the same round → resync starts.
    es.emit({ type: 'connected', roundId: TS, revision: 6 });
    assert.equal(state.fetches.length, 1, 'a resync was started');

    // That GET was issued before the translation; its body is the old snapshot.
    state.responses.push(round(5));

    // SSE delivers the translation first.
    es.emit({
      type: 'translations', roundId: TS, revision: 6,
      items: [{ id: 'news:0', zh: '夜间袭击后港口关闭', status: 'ok' }],
    });
    assert.equal(ctx.D.newsFeed[0].headlineZh, '夜间袭击后港口关闭');

    // ...and the slow GET lands afterwards.
    state.held.shift()();
    await flush();

    assert.equal(ctx.D.newsFeed[0].headlineZh, '夜间袭击后港口关闭',
      'the older same-round snapshot must not clear the Chinese headline');
  });

  it('a first hello with a newer revision of the same round triggers a resync', async () => {
    const { ctx, state } = makeHarness(round(5));
    state.responses.push(round(6, { translated: true }));
    ctx.connectSSE();
    FakeEventSource.instances[0].emit({ type: 'connected', roundId: TS, revision: 6 });
    await flush();

    assert.equal(state.fetches.length, 1, 'the gap between /api/data and the stream must be closed');
    assert.equal(ctx.D.newsFeed[0].headlineZh, '夜间袭击后港口关闭');
  });

  it('stamps the revision from a translations event onto the rendered data', () => {
    const { ctx } = makeHarness(round(5));
    ctx.connectSSE();
    FakeEventSource.instances[0].emit({
      type: 'translations', roundId: TS, revision: 7,
      items: [{ id: 'news:0', zh: '译文', status: 'ok' }],
    });
    assert.equal(ctx.D.revision, 7);
  });

  it('rejects a same-round update older than the version on screen', () => {
    const { ctx } = makeHarness(round(9, { translated: true }));
    ctx.connectSSE();
    FakeEventSource.instances[0].emit({ type: 'update', data: round(8) });
    assert.equal(ctx.D.newsFeed[0].headlineZh, '夜间袭击后港口关闭');
    assert.equal(ctx.D.revision, 9);
  });

  it('still accepts a same-round, same-revision snapshot (reconnect needs it)', async () => {
    const { ctx, state } = makeHarness(round(5));
    state.responses.push(round(5, { translated: true }));
    ctx.connectSSE();
    FakeEventSource.instances[0].drop();
    state.timers.pop()();
    FakeEventSource.instances[1].emit({ type: 'connected', roundId: TS, revision: 5 });
    await flush();
    assert.equal(ctx.D.newsFeed[0].headlineZh, '夜间袭击后港口关闭');
  });

  it('a new round wins regardless of its revision', () => {
    const { ctx } = makeHarness(round(20));
    ctx.connectSSE();
    const newer = round(1);
    newer.meta.timestamp = '2026-11-14T02:00:00.000Z';
    FakeEventSource.instances[0].emit({ type: 'update', data: newer });
    assert.equal(ctx.D.meta.timestamp, '2026-11-14T02:00:00.000Z');
  });
});
