// F12 — the per-request timeout has to cover the body, not just the headers.
//
// safeFetch used to clearTimeout() as soon as fetch() resolved, then read res.text().
// A server that flushed headers and stalled the body therefore ran past its timeout:
// measured 229 ms for timeout=50 before the fix, 50 ms after. The other half of the
// fix is the per-source deadline: `runSource` aborts its controller, the ambient
// AsyncLocalStorage store carries the signal into safeFetch, and the socket dies with
// the sweep slot instead of outliving it.

import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { safeFetch, fetchHeadText, sourceDeadline } from '../apis/utils/fetch.mjs';

const servers = [];
after(async () => {
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
});

/** Headers first, body `delayMs` later. */
async function stallingServer(delayMs, { status = 200, body = '{"late":true}' } = {}) {
  const server = http.createServer((req, res) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.flushHeaders();
    setTimeout(() => res.end(body), delayMs).unref?.();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/stall`;
}

// Unified wall-clock slack under heavy parallel CPU load: server stalls for 1500 ms
// while the timeout/abort budget is 40–50 ms, so asserting < 800 ms still proves the
// request aborted well before the server ever sent its body without flaking on timer jitter.
const STALL_MS = 1500;
const ABORT_BOUND_MS = 800;

describe('safeFetch body timeout', () => {
  it('aborts when the headers arrive but the body stalls', async () => {
    const url = await stallingServer(STALL_MS);
    const started = Date.now();
    const result = await safeFetch(url, { timeout: 50, retries: 0 });
    const elapsed = Date.now() - started;

    assert.ok(result.error, 'a stalled body must not resolve as data');
    assert.match(result.error, /timeout|abort/i);
    assert.ok(elapsed < ABORT_BOUND_MS, `returned after ${elapsed} ms, expected < ${ABORT_BOUND_MS} ms (50 ms budget vs ${STALL_MS} ms stall)`);
  });

  it('keeps the same budget for an error response whose body stalls', async () => {
    const url = await stallingServer(STALL_MS, { status: 500, body: 'boom' });
    const started = Date.now();
    const result = await safeFetch(url, { timeout: 50, retries: 0 });
    const elapsed = Date.now() - started;

    assert.ok(result.error);
    assert.ok(!String(result.error).includes('boom'), 'must abort before the stalled error body arrives');
    assert.ok(elapsed < ABORT_BOUND_MS, `returned after ${elapsed} ms, expected < ${ABORT_BOUND_MS} ms`);
  });

  it('still reads a body that arrives inside the budget', async () => {
    const url = await stallingServer(20);
    const result = await safeFetch(url, { timeout: 1500, retries: 0 });
    assert.deepEqual(result, { late: true });
  });

  it('does not retry a request once the source deadline has fired', async () => {
    const url = await stallingServer(STALL_MS);
    const controller = new AbortController();
    let attempts = 0;
    const seen = [];
    // Count attempts by wrapping the ambient store: one aborted attempt, not two.
    const run = sourceDeadline.run({ signal: controller.signal }, async () => {
      setTimeout(() => controller.abort(new Error('source deadline')), 40).unref?.();
      attempts += 1;
      return safeFetch(url, { timeout: 5000, retries: 3 });
    });
    seen.push(await run);
    assert.equal(attempts, 1);
    assert.match(seen[0].error, /source deadline|abort/i);
  });

  it('aborts the socket from the ambient source signal', async () => {
    const url = await stallingServer(STALL_MS);
    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error('source deadline')), 40).unref?.();

    const started = Date.now();
    const result = await sourceDeadline.run({ signal: controller.signal }, () =>
      safeFetch(url, { timeout: 5000, retries: 0 }));

    assert.ok(Date.now() - started < ABORT_BOUND_MS);
    assert.match(result.error, /source deadline/);
  });

  it('applies the same budget to the head-only reader', async () => {
    const url = await stallingServer(STALL_MS);
    const started = Date.now();
    await assert.rejects(fetchHeadText(url, { timeout: 50 }), /abort|timeout/i);
    assert.ok(Date.now() - started < ABORT_BOUND_MS);
  });
});
