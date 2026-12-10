// Delta threshold wiring (fourth review, F24).
//
// crucix.config.mjs documented VIX/WTI/count overrides, but server.mjs constructed
// MemoryManager without them and MemoryManager hard-coded `{}` in computeDelta().
// A user could change a threshold, restart, and see identical alerts. The tests
// below go from config (including the container env form) through MemoryManager to
// the engine, and check the real server wiring rather than only computeDelta().

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

import { MemoryManager } from '../lib/delta/memory.mjs';
import { normalizeThresholds, DeltaConfigError } from '../lib/delta/thresholds.mjs';
import { computeDelta } from '../lib/delta/engine.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = readFileSync(join(ROOT, 'server.mjs'), 'utf8');
const CONFIG = readFileSync(join(ROOT, 'crucix.config.mjs'), 'utf8');

const ENV_KEYS = ['DELTA_THRESHOLD_NUMERIC', 'DELTA_THRESHOLD_COUNT'];
const saved = {};
for (const key of ENV_KEYS) saved[key] = process.env[key];

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'crucix-thresholds-'));
  for (const key of ENV_KEYS) delete process.env[key];
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function sweep(timestamp, { wti = 100, urgent = 0 } = {}) {
  return {
    meta: { timestamp, sourcesOk: 29, sourcesQueried: 29 },
    energy: { wti },
    tg: { posts: [], urgent: Array.from({ length: urgent }, (_, i) => ({ text: `post ${i}` })) },
    metals: {}, health: [], fred: [], bls: [], treasury: {}, gscpi: {},
    thermal: [], air: [], nuke: [], who: [], news: [], ideas: [],
    acled: { totalEvents: 0, totalFatalities: 0 }, sdr: { total: 0, online: 0 },
  };
}

const keys = (delta) => [
  ...delta.signals.new, ...delta.signals.escalated, ...delta.signals.deescalated,
].map(s => s.key);

async function configThresholds() {
  const { default: config } = await import(`../crucix.config.mjs?f24=${Date.now()}-${Math.random()}`);
  return config.delta.thresholds;
}

describe('F24 · config reaches the engine', () => {
  it('a non-default WTI threshold from the environment changes the real memory path', async () => {
    process.env.DELTA_THRESHOLD_NUMERIC = '{"wti":10}';
    const thresholds = normalizeThresholds(await configThresholds());
    assert.deepEqual(thresholds, { numeric: { wti: 10 }, count: {} });

    const configured = new MemoryManager(dir, { thresholds });
    configured.addRun(sweep('2026-11-14T01:00:00.000Z'));
    const delta = configured.addRun(sweep('2026-11-14T01:15:00.000Z', { wti: 104 }));
    assert.equal(keys(delta).includes('wti'), false, '4% is below the configured 10%');

    // Control group: without the config the built-in 3% threshold does fire.
    const defaults = new MemoryManager(dir);
    defaults.addRun(sweep('2026-11-14T02:00:00.000Z'));
    const defaultDelta = defaults.addRun(sweep('2026-11-14T02:15:00.000Z', { wti: 104 }));
    assert.equal(keys(defaultDelta).includes('wti'), true);
    assert.equal(computeDelta(
      sweep('t2', { wti: 104 }), sweep('t1'), { numeric: { wti: 10 } }
    ).signals.escalated.some(s => s.key === 'wti'), false, 'the engine honours the override directly');
  });

  it('a count threshold from the environment suppresses urgent-post alerts', async () => {
    process.env.DELTA_THRESHOLD_COUNT = '{"urgent_posts":10}';
    const thresholds = normalizeThresholds(await configThresholds());
    const memory = new MemoryManager(dir, { thresholds });
    memory.addRun(sweep('2026-11-14T01:00:00.000Z', { urgent: 0 }));
    const delta = memory.addRun(sweep('2026-11-14T01:15:00.000Z', { urgent: 3 }));
    assert.equal(keys(delta).includes('urgent_posts'), false);
  });

  it('hand-edited config values and an absent override both work', () => {
    const memory = new MemoryManager(dir, { thresholds: { numeric: { vix: 40 }, count: { news_count: 99 } } });
    assert.deepEqual(memory.thresholds, { numeric: { vix: 40 }, count: { news_count: 99 } });
    assert.deepEqual(new MemoryManager(dir).thresholds, {});
    assert.deepEqual(normalizeThresholds(null), {});
    assert.deepEqual(new MemoryManager(dir, { thresholds: null }).thresholds, {});
  });

  it('thresholds survive a restart of the memory store', async () => {
    process.env.DELTA_THRESHOLD_NUMERIC = '{"wti":10}';
    const thresholds = normalizeThresholds(await configThresholds());
    const first = new MemoryManager(dir, { thresholds });
    first.addRun(sweep('2026-11-14T01:00:00.000Z'));
    const restarted = new MemoryManager(dir, { thresholds });
    const delta = restarted.addRun(sweep('2026-11-14T01:15:00.000Z', { wti: 104 }));
    assert.equal(keys(delta).includes('wti'), false);
  });
});

describe('F24 · invalid configuration is rejected', () => {
  const bad = [
    [{ numeric: { wti: -1 } }, /finite number/],
    [{ numeric: { wti: '5' } }, /finite number/],
    [{ numeric: { wti: Infinity } }, /finite number/],
    [{ numeric: { wti: Number.NaN } }, /finite number/],
    [{ numric: { wti: 5 } }, /unknown group/],
    [{ numeric: { 'bad key': 5 } }, /valid metric name/],
    [{ count: [] }, /must be an object/],
    ['5', /must be an object/],
  ];
  for (const [value, pattern] of bad) {
    it(`rejects ${JSON.stringify(value)}`, () => {
      assert.throws(() => new MemoryManager(dir, { thresholds: value }), (err) =>
        err instanceof DeltaConfigError && pattern.test(err.message));
    });
  }
});

describe('F24 · server wiring', () => {
  it('passes config.delta.thresholds into MemoryManager and fails loudly on bad values', () => {
    assert.match(SERVER, /new MemoryManager\(RUNS_DIR, \{ thresholds: config\.delta\?\.thresholds \}\)/);
    assert.match(SERVER, /err instanceof DeltaConfigError/);
    assert.match(SERVER, /FATAL: invalid delta configuration/);
  });

  it('the config file exposes both groups and the container env form', () => {
    assert.match(CONFIG, /DELTA_THRESHOLD_NUMERIC/);
    assert.match(CONFIG, /DELTA_THRESHOLD_COUNT/);
    assert.match(CONFIG, /numeric: \{/);
    assert.match(CONFIG, /count: \{/);
  });

  it('MemoryManager forwards its thresholds instead of an empty object', () => {
    const memorySource = readFileSync(join(ROOT, 'lib/delta/memory.mjs'), 'utf8');
    assert.match(memorySource, /computeDelta\(synthesizedData, previous, this\.thresholds, priorRuns\)/);
  });
});
