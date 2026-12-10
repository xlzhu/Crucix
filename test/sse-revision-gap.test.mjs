// SSE revision gaps (fifth review, F26).
//
// F21 stopped an *older* same-round snapshot from erasing a newer translation, but
// it promoted D.revision to the highest version of any received translations event.
// A translations event is only one batch: during a reconnect the client can be at
// revision 3 with only batch B applied, while the complete revision-2 GET (which
// contains batch A) is still in flight. Comparing the GET against D.revision=3
// rejected it, leaving a "newer" but incomplete page.
//
// These tests drive the real SSE block from jarvis.html in a VM, with a fetch whose
// response can be held until the test releases it.

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
    this.url = url; this.closed = false; this.onmessage = null; this.onerror = null;
    FakeEventSource.instances.push(this);
  }
  close() { this.closed = true; }
  emit(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
  drop() { this.onerror?.(new Error('network down')); }
}

const TS = '2026-11-14T00:00:00.000Z';
const TS2 = '2026-11-14T01:00:00.000Z';

function round(revision, items, timestamp = TS) {
  return {
    meta: { timestamp, sourcesOk: 28, sourcesQueried: 29 },
    revision,
    newsFeed: items.map(({ headline, zh }) => ({
      headline, ...(zh ? { headlineZh: zh } : {}),
    })),
  };
}

function makeHarness(initialData) {
  const state = {
    fetches: [], responses: [], held: [], holdFetch: false,
    timers: [], applied: [], reinits: 0,
  };
  const ctx = {
    D: initialData,
    location: { protocol: 'http:' },
    document: { querySelector: () => null },
    EventSource: FakeEventSource,
    setTimeout: (fn) => { state.timers.push(fn); return state.timers.length; },
    reinit: () => { state.reinits += 1; },
    renderLower: () => {}, renderRight: () => {},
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
      if (state.holdFetch) state.held.push(deliver); else deliver();
    });
  };
  ctx.applyTranslations = (items) => {
    let changed = false;
    for (const it of items || []) {
      const m = /^news:(\d+)$/.exec(String(it?.id || ''));
      if (!m || !it.zh) continue;
      const target = ctx.D?.newsFeed?.[Number(m[1])];
      if (!target) continue;
      target.headlineZh = it.zh;
      state.applied.push(it.zh);
      changed = true;
    }
    return changed;
  };

  vm.runInContext(extractSseBlock(), ctx);
  return { ctx, state };
}

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

beforeEach(() => { FakeEventSource.reset(); });

describe('F26 · a reconnect must recover a complete round', () => {
  it('applies the in-flight baseline snapshot and replays the newer increment', async () => {
    const { ctx, state } = makeHarness(round(1, [{ headline: 'A' }, { headline: 'B' }]));
    state.holdFetch = true;
    ctx.connectSSE();
    FakeEventSource.instances[0].drop();
    state.timers.pop()();                       // reconnect -> second EventSource
    const es = FakeEventSource.instances[1];

    // The server advertises revision 2; the GET carries the complete revision-2
    // snapshot, including the translation (甲) that was missed while offline.
    es.emit({ type: 'connected', roundId: TS, revision: 2 });
    state.responses.push(round(2, [{ headline: 'A', zh: '译文甲' }, { headline: 'B' }]));

    // A revision-3 batch arrives before the GET and must not be mistaken for full
    // coverage of the round.
    es.emit({ type: 'translations', roundId: TS, revision: 3, items: [{ id: 'news:1', zh: '译文乙' }] });
    state.held.shift()();
    await flush();

    assert.equal(ctx.D.newsFeed[0].headlineZh, '译文甲', 'the missed increment is restored');
    assert.equal(ctx.D.newsFeed[1].headlineZh, '译文乙', 'the newer increment survives');
    assert.equal(ctx.D.revision, 3);
    assert.equal(state.reinits, 1, 'the baseline snapshot really was applied');
  });

  it('replays buffered increments in version order, not arrival order', async () => {
    const { ctx, state } = makeHarness(round(1, [{ headline: 'A' }]));
    state.holdFetch = true;
    ctx.connectSSE();
    const es = FakeEventSource.instances[0];
    es.emit({ type: 'connected', roundId: TS, revision: 4 });
    state.responses.push(round(3, [{ headline: 'A' }]));

    es.emit({ type: 'translations', roundId: TS, revision: 5, items: [{ id: 'news:0', zh: '译文-5' }] });
    es.emit({ type: 'translations', roundId: TS, revision: 4, items: [{ id: 'news:0', zh: '译文-4' }] });
    state.held.shift()();
    await flush();

    assert.deepEqual(state.applied.slice(-2), ['译文-4', '译文-5']);
    assert.equal(ctx.D.newsFeed[0].headlineZh, '译文-5', 'the highest version wins');
    assert.equal(ctx.D.revision, 5);
  });

  it('on reconnect, pulls once more when the complete baseline is behind the handshake', async () => {
    const { ctx, state } = makeHarness(round(1, [{ headline: 'A' }]));
    ctx.connectSSE();
    FakeEventSource.instances[0].drop();
    state.timers.pop()();
    const es = FakeEventSource.instances[1];
    state.responses.push(round(2, [{ headline: 'A' }]));
    state.responses.push(round(5, [{ headline: 'A', zh: '最新译文' }]));
    state.responses.push(round(9, [{ headline: 'A', zh: '不该被取到' }]));

    es.emit({ type: 'connected', roundId: TS, revision: 5 });
    await flush();

    assert.equal(state.fetches.length, 2, 'exactly one bounded retry');
    assert.equal(state.responses.length, 1, 'the third snapshot is never requested');
    assert.equal(ctx.D.revision, 5);
    assert.equal(ctx.D.newsFeed[0].headlineZh, '最新译文');
  });

  it('does not let a partial increment hide an incomplete baseline', async () => {
    const { ctx, state } = makeHarness(round(1, [{ headline: 'A' }]));
    state.holdFetch = true;
    ctx.connectSSE();
    FakeEventSource.instances[0].drop();
    state.timers.pop()();
    const es = FakeEventSource.instances[1];

    es.emit({ type: 'connected', roundId: TS, revision: 5 });
    state.responses.push(round(2, [{ headline: 'A' }]));
    state.responses.push(round(5, [{ headline: 'A', zh: '完整译文' }]));

    // A revision-5 increment pushes D.revision to 5 before the baseline GET lands.
    // The retry decision must look at coveredRev (2), not the displayed version.
    es.emit({ type: 'translations', roundId: TS, revision: 5, items: [{ id: 'news:0', zh: '增量译文' }] });
    state.holdFetch = false;
    state.held.shift()();
    await flush();

    assert.equal(state.fetches.length, 2, 'the complete snapshot is still pulled');
    assert.equal(ctx.D.newsFeed[0].headlineZh, '完整译文');
    assert.equal(ctx.D.revision, 5);
  });

  it('does not replay an old round\'s increments onto a newer round', () => {
    const { ctx, state } = makeHarness(round(1, [{ headline: 'A' }]));
    state.holdFetch = true;
    ctx.connectSSE();
    const es = FakeEventSource.instances[0];
    es.emit({ type: 'connected', roundId: TS, revision: 4 });
    es.emit({ type: 'translations', roundId: TS, revision: 4, items: [{ id: 'news:0', zh: '旧译文' }] });

    es.emit({ type: 'update', data: round(10, [{ headline: 'A' }], TS2) });
    assert.equal(ctx.D.meta.timestamp, TS2);
    assert.equal(ctx.D.newsFeed[0].headlineZh, undefined,
      'the new round is not contaminated by the previous round\'s translation');

    state.responses.push(round(4, [{ headline: 'A', zh: '旧译文' }], TS));
    state.held.shift()();
    assert.equal(ctx.D.meta.timestamp, TS2, 'the stale GET cannot roll the round back');
  });

  it('still rejects a same-round snapshot older than the complete baseline', () => {
    const { ctx } = makeHarness(round(9, [{ headline: 'A', zh: '已有译文' }]));
    ctx.connectSSE();
    FakeEventSource.instances[0].emit({ type: 'update', data: round(8, [{ headline: 'A' }]) });
    assert.equal(ctx.D.newsFeed[0].headlineZh, '已有译文');
    assert.equal(ctx.D.revision, 9);
  });
});
