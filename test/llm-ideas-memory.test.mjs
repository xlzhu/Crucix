// LLM idea history (third review, F20).
//
// The sweep archived itself with `ideas: []` and only then generated the ideas, so
// memory.getLastRun() — used as the "don't repeat these" context — returned the record
// that had just been inserted, with an empty list. Two rounds in a row therefore never
// knew what the previous round had suggested, and the hot/cold history never contained
// the ideas the dashboard displayed.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

import { MemoryManager } from '../lib/delta/memory.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function sweep(timestamp) {
  return {
    meta: { timestamp, sourcesOk: 29, sourcesQueried: 29 },
    air: [],
    thermal: [],
    tg: { urgent: [], topPosts: [] },
    who: [],
    acled: { totalEvents: 0, totalFatalities: 0 },
    sdr: { total: 0, online: 0 },
    news: [],
    ideas: [],
  };
}

const idea = (title) => ({ title, type: 'LONG', confidence: 0.7, note: 'dropped by compaction' });

let dir;
let memory;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'crucix-memory-'));
  memory = new MemoryManager(dir);
});
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('ideas survive the archive they were generated after', () => {
  it('archives the round empty, then records what the LLM produced', () => {
    memory.addRun(sweep('2026-11-13T00:00:00.000Z'));
    assert.deepEqual(memory.getLastRun().ideas, [], 'ideas do not exist yet at addRun time');

    assert.equal(memory.updateRunIdeas('2026-11-13T00:00:00.000Z', [idea('Buy gold')]), true);

    const stored = memory.getLastRun().ideas;
    assert.equal(stored.length, 1);
    assert.equal(stored[0].title, 'Buy gold');
    // Same compact shape addRun would have produced.
    assert.deepEqual(Object.keys(stored[0]).sort(), ['confidence', 'title', 'type']);
  });

  it('gives the next round the previous round’s ideas', () => {
    // Round 1
    const previous1 = memory.getLastRun()?.ideas || [];
    assert.deepEqual(previous1, []);
    memory.addRun(sweep('2026-11-13T00:00:00.000Z'));
    memory.updateRunIdeas('2026-11-13T00:00:00.000Z', [idea('Buy gold'), idea('Short EUR')]);

    // Round 2 — read *before* addRun, the way server.mjs does it now.
    const previous2 = memory.getLastRun()?.ideas || [];
    assert.deepEqual(previous2.map(i => i.title), ['Buy gold', 'Short EUR']);

    memory.addRun(sweep('2026-11-13T01:00:00.000Z'));
    assert.equal(memory.getLastRun().meta.timestamp, '2026-11-13T01:00:00.000Z');
    assert.deepEqual(memory.getLastRun().ideas, [], 'the new round starts empty');
  });

  it('persists the write-back to hot.json', () => {
    memory.addRun(sweep('2026-11-13T00:00:00.000Z'));
    memory.updateRunIdeas('2026-11-13T00:00:00.000Z', [idea('Buy gold')]);

    const onDisk = JSON.parse(readFileSync(join(dir, 'memory', 'hot.json'), 'utf8'));
    assert.equal(onDisk.runs[0].data.ideas[0].title, 'Buy gold');

    const reloaded = new MemoryManager(dir);
    assert.equal(reloaded.getLastRun().ideas[0].title, 'Buy gold');
  });

  it('does not touch history when the round is unknown', () => {
    memory.addRun(sweep('2026-11-13T00:00:00.000Z'));
    assert.equal(memory.updateRunIdeas('2020-01-01T00:00:00.000Z', [idea('x')]), false);
    assert.deepEqual(memory.getLastRun().ideas, []);
  });
});

describe('server wiring', () => {
  const server = readFileSync(join(ROOT, 'server.mjs'), 'utf8');

  it('reads previousIdeas before archiving the current round', () => {
    const read = server.indexOf('const previousIdeas = memory.getLastRun()');
    const archive = server.indexOf('memory.addRun(synthesized)');
    assert.ok(read > 0 && archive > 0, 'both statements must exist');
    assert.ok(read < archive, 'reading after addRun returns the empty current round');
  });

  it('writes the generated ideas back into the archived run', () => {
    const generate = server.indexOf('await generateLLMIdeas(');
    const writeBack = server.indexOf('memory.updateRunIdeas(');
    assert.ok(generate > 0 && writeBack > 0);
    assert.ok(writeBack > generate, 'the write-back has to happen after generation');
  });

  it('does not call getLastRun a second time for the dedup context', () => {
    assert.doesNotMatch(server, /const previousIdeas = memory\.getLastRun\(\)\?\.ideas \|\| \[\];\s*\n\s*const llmIdeas/);
  });
});
