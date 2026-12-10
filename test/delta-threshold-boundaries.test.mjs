// Delta threshold boundaries (fifth review, F28 + F29).
//
// F28: KEY_RE only checked the *shape* of a metric name, so `wtii`, `WTI` or a
// count metric placed in the numeric group was accepted and then silently ignored
// by computeDelta(). Validation now uses the engine's own registry.
// F29: a zero threshold made `Math.abs(0) >= 0` true and severity `0 >= 0 * 5`
// critical, so an unchanged count produced a critical signal.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeThresholds, DeltaConfigError } from '../lib/delta/thresholds.mjs';
import {
  computeDelta,
  DELTA_METRIC_KEYS,
  DEFAULT_NUMERIC_THRESHOLDS,
  DEFAULT_COUNT_THRESHOLDS,
} from '../lib/delta/engine.mjs';

function sweep(timestamp, urgent = 0) {
  return {
    meta: { timestamp, sourcesOk: 29, sourcesQueried: 29 },
    tg: { posts: [], urgent: Array.from({ length: urgent }, (_, i) => ({ text: `post ${i}` })) },
    thermal: [], air: [], who: [], news: [], ideas: [],
    fred: [], bls: [], treasury: {}, gscpi: {}, metals: {}, health: [], nuke: [],
    acled: { totalEvents: 0, totalFatalities: 0 }, sdr: { total: 0, online: 0 },
  };
}

function signalOf(delta, key) {
  return [...delta.signals.new, ...delta.signals.escalated, ...delta.signals.deescalated]
    .find(s => s.key === key);
}

describe('F28 · metric names are validated against the engine registry', () => {
  it('publishes allowlists generated from the very metrics computeDelta() reads', () => {
    assert.deepEqual([...DELTA_METRIC_KEYS.numeric].sort(), Object.keys(DEFAULT_NUMERIC_THRESHOLDS).sort());
    assert.deepEqual([...DELTA_METRIC_KEYS.count].sort(), Object.keys(DEFAULT_COUNT_THRESHOLDS).sort());
  });

  const unknown = [
    [{ numeric: { wtii: 10 } }, /not a known numeric metric/],        // near miss
    [{ numeric: { WTI: 10 } }, /not a known numeric metric/],         // wrong case
    [{ numeric: { urgent_posts: 10 } }, /belongs to the count group/], // wrong group
    [{ count: { wti: 10 } }, /belongs to the numeric group/],
    [{ count: { thermal_totl: 10 } }, /not a known count metric/],
  ];
  for (const [value, pattern] of unknown) {
    it(`rejects ${JSON.stringify(value)}`, () => {
      assert.throws(() => normalizeThresholds(value), (err) =>
        err instanceof DeltaConfigError && pattern.test(err.message));
    });
  }

  it('still accepts real metrics, including keys that start with a digit', () => {
    assert.deepEqual(normalizeThresholds({
      numeric: { wti: 10, '10y2y': 12 },
      count: { urgent_posts: 2, thermal_total: 100 },
    }), {
      numeric: { wti: 10, '10y2y': 12 },
      count: { urgent_posts: 2, thermal_total: 100 },
    });
  });
});

describe('F29 · zero thresholds and unchanged counts', () => {
  it('refuses 0 in both groups instead of flagging unchanged metrics', () => {
    for (const value of [{ numeric: { wti: 0 } }, { count: { urgent_posts: 0 } }]) {
      assert.throws(() => normalizeThresholds(value), (err) =>
        err instanceof DeltaConfigError && /finite number > 0/.test(err.message) &&
        /Use 1/.test(err.message));
    }
  });

  it('keeps rejecting negative, non-finite and non-numeric values', () => {
    for (const value of [
      { numeric: { wti: -1 } }, { numeric: { wti: Number.NaN } },
      { numeric: { wti: Infinity } }, { numeric: { wti: '5' } },
    ]) {
      assert.throws(() => normalizeThresholds(value), DeltaConfigError);
    }
  });

  const cases = [
    ['zero threshold, zero change', { count: { urgent_posts: 0 } }, 0, 0, null],
    ['zero threshold, positive change', { count: { urgent_posts: 0 } }, 0, 2, 2],
    ['zero threshold, negative change', { count: { urgent_posts: 0 } }, 2, 0, -2],
    ['default threshold, zero change', {}, 0, 0, null],
    ['threshold 1, change of 1', { count: { urgent_posts: 1 } }, 0, 1, 1],
  ];
  for (const [name, overrides, previous, current, expectedChange] of cases) {
    it(`${name}`, () => {
      const delta = computeDelta(
        sweep('2026-11-14T01:15:00.000Z', current),
        sweep('2026-11-14T01:00:00.000Z', previous),
        overrides,
      );
      const signal = signalOf(delta, 'urgent_posts');
      if (expectedChange === null) {
        assert.equal(signal, undefined, 'an unchanged count must not produce a signal');
        assert.equal(delta.summary.totalChanges, 0);
      } else {
        assert.ok(signal, 'a real change must still produce a signal');
        assert.equal(signal.change, expectedChange);
        assert.notEqual(signal.severity, 'critical', 'zero must not be the severity multiplier');
      }
    });
  }
});
