// Single-source failure isolation — regression tests
//
// Verifies that one failing data source cannot take down the sweep:
// runSource() must convert a throw (or hang) into a structured error entry
// instead of rejecting, so the remaining sources still reach the dashboard.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runSource } from '../apis/briefing.mjs';

describe('runSource failure isolation', () => {
  it('returns an error entry instead of throwing when a source rejects', async () => {
    const result = await runSource('Broken-Source', async () => {
      throw new Error('simulated upstream failure');
    });

    assert.equal(result.name, 'Broken-Source');
    assert.equal(result.status, 'error');
    assert.equal(result.error, 'simulated upstream failure');
    assert.equal(typeof result.durationMs, 'number');
  });

  it('captures synchronous throws from a source function', async () => {
    const result = await runSource('Sync-Thrower', () => {
      throw new Error('bad payload');
    });

    assert.equal(result.status, 'error');
    assert.equal(result.error, 'bad payload');
  });

  it('keeps healthy sources unaffected by a failing sibling', async () => {
    const [broken, healthy] = await Promise.all([
      runSource('Broken-Source', async () => { throw new Error('boom'); }),
      runSource('Healthy-Source', async () => ({ value: 42 })),
    ]);

    assert.equal(broken.status, 'error');
    assert.equal(healthy.status, 'ok');
    assert.deepEqual(healthy.data, { value: 42 });
  });

  it('records the failing source name so it can be surfaced in status output', async () => {
    // Mirrors the shape that /api/data exposes: errors[] entries carry name + error.
    const results = await Promise.all([
      runSource('GDELT', async () => { throw new Error('Source GDELT timed out after 30s'); }),
      runSource('USGS', async () => ({ quakes: [] })),
    ]);

    const errors = results.filter((r) => r.status !== 'ok').map((r) => ({ name: r.name, error: r.error }));
    assert.deepEqual(errors, [{ name: 'GDELT', error: 'Source GDELT timed out after 30s' }]);

    const ok = results.filter((r) => r.status === 'ok').map((r) => r.name);
    assert.deepEqual(ok, ['USGS']);
  });
});
