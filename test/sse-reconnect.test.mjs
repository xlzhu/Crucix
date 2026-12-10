// SSE reconnect behaviour (third review, F19).
//
// Previously the server sent a bare `{"type":"connected"}` and the client just opened
// a new EventSource after an error. Anything that happened while the stream was down
// — a finished sweep, a finished translation batch — was never seen again: the page
// kept rendering the old round until the next full sweep, and kept showing English
// for text that had been translated in the meantime.
//
// This test runs the *real* connectSSE() out of jarvis.html inside a VM context, with
// a fake EventSource and fetch, so the behaviour is exercised rather than a copy of it.

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');

function extractBlock() {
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

function makeHarness(initialData) {
  const state = {
    fetches: [],
    responses: [],
    applied: [],
    reinits: 0,
    timers: [],
  };

  const ctx = vm.createContext({
    D: initialData,
    location: { protocol: 'http:' },
    document: { querySelector: () => null },
    EventSource: FakeEventSource,
    setTimeout: (fn) => { state.timers.push(fn); return state.timers.length; },
    fetch: (url) => {
      state.fetches.push(url);
      const next = state.responses.shift();
      if (!next) return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
      return Promise.resolve({ ok: true, status: 200, json: async () => next });
    },
    reinit: () => { state.reinits += 1; },
    applyTranslations: (items) => { state.applied.push(...(items || [])); return true; },
    renderLower: () => {},
    renderRight: () => {},
    t: (_key, fallback) => fallback || _key,
  });

  vm.runInContext(extractBlock(), ctx);
  return { ctx, state };
}

/** Let the fetch().then().then() chain inside resync() settle. */
async function flush() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

const round = (ts) => ({
  meta: { timestamp: ts, sourcesOk: 1, sourcesQueried: 1 },
  newsFeed: [{ headline: `headline ${ts}`, headlineFull: `headline ${ts}` }],
});

beforeEach(() => { FakeEventSource.reset(); });

describe('first connection', () => {
  it('does not refetch when the hello round is the one already rendered', async () => {
    const { ctx, state } = makeHarness(round('2026-11-13T00:00:00.000Z'));
    ctx.connectSSE();
    FakeEventSource.instances[0].emit({ type: 'connected', roundId: '2026-11-13T00:00:00.000Z' });
    await flush();

    assert.equal(state.fetches.length, 0);
  });

  it('refetches when a round landed between /api/data and the stream', async () => {
    const { ctx, state } = makeHarness(round('2026-11-13T00:00:00.000Z'));
    state.responses.push(round('2026-11-13T01:00:00.000Z'));
    ctx.connectSSE();
    FakeEventSource.instances[0].emit({ type: 'connected', roundId: '2026-11-13T01:00:00.000Z' });
    await flush();

    assert.equal(state.fetches.length, 1);
    assert.equal(ctx.D.meta.timestamp, '2026-11-13T01:00:00.000Z');
    assert.equal(state.reinits, 1);
  });
});

describe('after a dropped connection', () => {
  it('reconnects and refetches even when the round id is unchanged', async () => {
    const { ctx, state } = makeHarness(round('2026-11-13T00:00:00.000Z'));
    ctx.connectSSE();
    const first = FakeEventSource.instances[0];
    first.emit({ type: 'connected', roundId: '2026-11-13T00:00:00.000Z' });
    await flush();
    assert.equal(state.fetches.length, 0);

    // Connection drops, the 5 s timer fires, a second EventSource is opened.
    first.drop();
    assert.equal(first.closed, true);
    assert.equal(state.timers.length, 1);
    state.timers.pop()();
    assert.equal(FakeEventSource.instances.length, 2);

    // Same round: translations finished while the stream was down, so the snapshot
    // still has to be pulled — that is where the Chinese text lives.
    state.responses.push(round('2026-11-13T00:00:00.000Z'));
    FakeEventSource.instances[1].emit({ type: 'connected', roundId: '2026-11-13T00:00:00.000Z' });
    await flush();

    assert.equal(state.fetches.length, 1);
  });

  it('picks up a round that completed while offline', async () => {
    const { ctx, state } = makeHarness(round('2026-11-13T00:00:00.000Z'));
    ctx.connectSSE();
    FakeEventSource.instances[0].drop();
    state.timers.pop()();

    state.responses.push(round('2026-11-13T02:00:00.000Z'));
    FakeEventSource.instances[1].emit({ type: 'connected', roundId: '2026-11-13T02:00:00.000Z' });
    await flush();

    assert.equal(ctx.D.meta.timestamp, '2026-11-13T02:00:00.000Z');
  });
});

describe('out-of-order payloads', () => {
  it('ignores a snapshot older than what is on screen', async () => {
    const { ctx, state } = makeHarness(round('2026-11-13T05:00:00.000Z'));
    state.responses.push(round('2026-11-13T00:00:00.000Z')); // slow GET from before the drop
    ctx.connectSSE();
    // The server says it holds a newer round, so the client refetches — and gets a
    // stale body back (a request that had been in flight since before the update).
    FakeEventSource.instances[0].emit({ type: 'connected', roundId: '2026-11-13T09:00:00.000Z' });
    await flush();

    assert.equal(state.fetches.length, 1, 'the resync did run');
    assert.equal(ctx.D.meta.timestamp, '2026-11-13T05:00:00.000Z', 'but it did not roll back');
  });

  it('ignores an update event older than what is on screen', async () => {
    const { ctx, state } = makeHarness(round('2026-11-13T05:00:00.000Z'));
    ctx.connectSSE();
    const es = FakeEventSource.instances[0];
    es.emit({ type: 'connected', roundId: '2026-11-13T05:00:00.000Z' });
    await flush();

    es.emit({ type: 'update', data: round('2026-11-13T04:00:00.000Z') });
    assert.equal(ctx.D.meta.timestamp, '2026-11-13T05:00:00.000Z');

    es.emit({ type: 'update', data: round('2026-11-13T06:00:00.000Z') });
    assert.equal(ctx.D.meta.timestamp, '2026-11-13T06:00:00.000Z');
  });
});

describe('translations events still respect the round', () => {
  it('applies translations for the current round and drops older ones', () => {
    const { ctx, state } = makeHarness(round('2026-11-13T05:00:00.000Z'));
    ctx.connectSSE();
    const es = FakeEventSource.instances[0];

    es.emit({ type: 'translations', roundId: '2026-11-13T04:00:00.000Z', items: [{ id: 'news:0', zh: '旧' }] });
    assert.equal(state.applied.length, 0);

    es.emit({ type: 'translations', roundId: '2026-11-13T05:00:00.000Z', items: [{ id: 'news:0', zh: '新' }] });
    assert.equal(state.applied.length, 1);
    assert.equal(state.applied[0].zh, '新');
  });
});
