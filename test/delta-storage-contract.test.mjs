// Delta history contract (fourth review, F23).
//
// computeDelta() reads previous.metals.gold/silver and previous.health, but
// _compactForStorage() saved neither. The "previous" of the next round is that
// compacted record, so gold/silver moves were never reported and a stable set of
// failing sources was reported as a brand-new degradation every round.
//
// Separately, synthesize() built `health` from data.sources — which fullBriefing()
// populates with *successful* sources only — so `err` was false for every entry even
// before storage dropped the field. buildHealth() now reads the full timing/errors
// picture.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

import { MemoryManager, DELTA_INPUT_FIELDS } from '../lib/delta/memory.mjs';
import { computeDelta } from '../lib/delta/engine.mjs';
import { buildHealth } from '../dashboard/inject.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
void ROOT;

function sweep(timestamp, { gold = 100, silver = 10, down = 3 } = {}) {
  return {
    meta: { timestamp, sourcesOk: 29 - down, sourcesQueried: 29, sourcesFailed: down },
    metals: {
      gold, silver,
      goldChange: 0, goldChangePct: 0, goldRecent: [gold],
      silverChange: 0, silverChangePct: 0, silverRecent: [silver],
    },
    health: [
      ...Array.from({ length: down }, (_, i) => ({ n: `Failed${i}`, err: true, stale: false })),
      ...Array.from({ length: 29 - down }, (_, i) => ({ n: `Ok${i}`, err: false, stale: false })),
    ],
    fred: [], energy: {}, bls: [], treasury: {}, gscpi: {},
    tg: { posts: [], urgent: [] },
    thermal: [], air: [], nuke: [], who: [], news: [], ideas: [],
    acled: { totalEvents: 0, totalFatalities: 0 },
    sdr: { total: 0, online: 0, zones: [] },
  };
}

function hasSignal(delta, key) {
  if (!delta) return false;
  return ['new', 'escalated', 'deescalated']
    .some(group => (delta.signals[group] || []).some(s => s.key === key));
}

let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'crucix-delta-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const twoRounds = () => [sweep('2026-11-14T01:00:00.000Z'), sweep('2026-11-14T01:15:00.000Z', { gold: 110, silver: 12 })];

describe('F23 · stored history keeps every delta input', () => {
  it('reports the same signals as a direct comparison of two full rounds', () => {
    const [a, b] = twoRounds();
    const direct = computeDelta(b, a, {}, []);
    assert.equal(hasSignal(direct, 'gold'), true, 'direct: gold moved 10%');
    assert.equal(hasSignal(direct, 'silver'), true, 'direct: silver moved 20%');
    assert.equal(hasSignal(direct, 'source_degradation'), false, 'direct: the same 3 sources were already down');

    const memory = new MemoryManager(dir);
    memory.addRun(a);
    const stored = memory.addRun(b);

    assert.equal(hasSignal(stored, 'gold'), true, 'stored: metals must survive compaction');
    assert.equal(hasSignal(stored, 'silver'), true);
    assert.equal(hasSignal(stored, 'source_degradation'), false,
      'stored: a persistent failure must not be re-announced every round');
  });

  it('keeps the contract after a process restart (hot.json reload)', () => {
    const [a, b] = twoRounds();
    const first = new MemoryManager(dir);
    first.addRun(a);

    const restarted = new MemoryManager(dir);   // reads hot.json from disk
    const stored = restarted.addRun(b);
    assert.equal(hasSignal(stored, 'gold'), true);
    assert.equal(hasSignal(stored, 'source_degradation'), false);
    assert.ok(readFileSync(join(dir, 'memory/hot.json'), 'utf8').includes('"metals"'));
  });

  it('compaction retains every field the delta engine reads', () => {
    const memory = new MemoryManager(dir);
    const compact = memory._compactForStorage(sweep('2026-11-14T01:00:00.000Z'));
    const missing = DELTA_INPUT_FIELDS.filter(key => compact[key] === undefined);
    assert.deepEqual(missing, [], `compaction dropped: ${missing.join(', ')}`);
    assert.equal(compact.metals.gold, 100);
    assert.equal(compact.metals.silver, 10);
    assert.equal(compact.health.filter(s => s.err).length, 3);
  });

  it('does not duplicate a degradation when the failing set genuinely grows', () => {
    const memory = new MemoryManager(dir);
    memory.addRun(sweep('2026-11-14T01:00:00.000Z', { down: 0 }));
    const grew = memory.addRun(sweep('2026-11-14T01:15:00.000Z', { down: 4 }));
    assert.equal(hasSignal(grew, 'source_degradation'), true);
    const steady = memory.addRun(sweep('2026-11-14T01:30:00.000Z', { down: 4 }));
    assert.equal(hasSignal(steady, 'source_degradation'), false);
  });
});

describe('F23 · health covers failed sources', () => {
  it('marks sources that fullBriefing() left out of data.sources', () => {
    const raw = {
      sources: { FRED: { stale: false }, EIA: { stale: true } },
      timing: {
        FRED: { status: 'ok', ms: 120 },
        EIA: { status: 'ok', ms: 300 },
        GDELT: { status: 'error', ms: 11000 },
        Comtrade: { status: 'error', ms: 30000 },
      },
      errors: [
        { name: 'GDELT', error: 'HTTP 429' },
        { name: 'Comtrade', error: 'timed out' },
      ],
    };
    const health = buildHealth(raw);
    assert.equal(health.length, 4);
    assert.deepEqual(health.filter(s => s.err).map(s => s.n), ['GDELT', 'Comtrade']);
    assert.equal(health.find(s => s.n === 'EIA').stale, true);
    assert.equal(health.find(s => s.n === 'FRED').err, false);
  });

  it('falls back to data.sources when an older archive has no timing block', () => {
    const health = buildHealth({ sources: { FRED: {}, EIA: {} }, errors: [] });
    assert.deepEqual(health.map(s => s.n), ['FRED', 'EIA']);
    assert.equal(health.every(s => s.err === false), true);
  });
});
