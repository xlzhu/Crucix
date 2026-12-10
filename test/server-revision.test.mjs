// Server-side round revision (fourth review, F21).
//
// The browser can only order same-round payloads if the server actually increments
// a version on every mutation. This test executes the *real* roundHello()/broadcast()
// block out of server.mjs in a VM and checks the state machine across a sweep, a
// translation batch, and the next sweep — not just that a string appears in a file.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = readFileSync(join(ROOT, 'server.mjs'), 'utf8');

function extractBroadcastBlock() {
  const start = SOURCE.indexOf('function roundHello() {');
  const end = SOURCE.indexOf('// === Sweep Cycle ===');
  assert.ok(start > 0 && end > start, 'broadcast block markers moved — update this test');
  return SOURCE.slice(start, end);
}

function makeServer() {
  const writes = [];
  const clients = new Set([{ write: (msg) => writes.push(msg) }]);
  const ctx = vm.createContext({
    dataRevision: 0,
    currentData: null,
    sweepInProgress: false,
    sseClients: clients,
    JSON,
    Date,
  });
  vm.runInContext(extractBroadcastBlock(), ctx);
  const sent = () => writes.map(w => JSON.parse(w.replace(/^data: /, '').trim()));
  return { ctx, sent };
}

describe('F21 · server revision state machine', () => {
  it('starts at zero and reports the current round in the hello', () => {
    const { ctx } = makeServer();
    ctx.currentData = { meta: { timestamp: '2026-11-14T01:00:00.000Z' } };
    const hello = ctx.roundHello();
    assert.equal(hello.type, 'connected');
    assert.equal(hello.roundId, '2026-11-14T01:00:00.000Z');
    assert.equal(hello.revision, 0);
  });

  it('raises the version on a sweep update and on every translation batch', () => {
    const { ctx, sent } = makeServer();
    const round = { meta: { timestamp: '2026-11-14T01:00:00.000Z' }, newsFeed: [] };
    ctx.currentData = round;

    ctx.broadcast({ type: 'sweep_start', timestamp: '2026-11-14T01:00:00.000Z' });
    assert.equal(ctx.roundHello().revision, 0, 'a sweep start is not a data mutation');

    ctx.broadcast({ type: 'update', data: round });
    assert.equal(round.revision, 1, 'the snapshot itself carries the version');
    assert.equal(ctx.roundHello().revision, 1);

    ctx.broadcast({ type: 'translations', roundId: round.meta.timestamp, items: [{ id: 'news:0', zh: '译文' }] });
    ctx.broadcast({ type: 'translations', roundId: round.meta.timestamp, items: [{ id: 'news:1', zh: '译文二' }] });
    assert.equal(round.revision, 3, 'each batch mutates currentData and must raise the version');
    assert.equal(ctx.roundHello().revision, 3);

    assert.deepEqual(sent().map(m => m.revision), [undefined, 1, 2, 3]);
  });

  it('keeps counting across rounds and stamps the new object', () => {
    const { ctx } = makeServer();
    ctx.currentData = { meta: { timestamp: '2026-11-14T01:00:00.000Z' } };
    ctx.broadcast({ type: 'update', data: ctx.currentData });
    ctx.broadcast({ type: 'translations', roundId: '2026-11-14T01:00:00.000Z', items: [] });

    const second = { meta: { timestamp: '2026-11-14T01:15:00.000Z' } };
    ctx.currentData = second;
    ctx.broadcast({ type: 'update', data: second });
    assert.equal(second.revision, 3);
    const hello = ctx.roundHello();
    assert.equal(hello.roundId, '2026-11-14T01:15:00.000Z');
    assert.equal(hello.revision, 3);
  });

  it('wires the same counter into /api/data and the SSE handshake', () => {
    // D12=甲: the /api/data snapshot is projected through withDisplayView (shallow
    // outer copy) before stamping revision; accept the pre-AIHOT form too so this
    // baseline test stays valid for both the original and the wired implementation.
    assert.match(SOURCE, /res\.json\(\{ \.\.\.(?:withDisplayView\(currentData, Date\.now\(\)\)|currentData), revision: dataRevision \}\)/,
      'a snapshot is stamped at response time');
    assert.match(SOURCE, /res\.write\(`data: \$\{JSON\.stringify\(roundHello\(\)\)\}\\n\\n`\)/,
      'the hello goes out on connection');
    assert.match(SOURCE, /let dataRevision = 0;/);
  });
});
