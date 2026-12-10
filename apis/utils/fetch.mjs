// Shared fetch utility with timeout, retries, and error handling

import { AsyncLocalStorage } from 'node:async_hooks';

// The sweep gives every source a deadline (`runSource`), but a source function has no
// way to receive a signal: they are plain `async () => …` exports called by name. The
// ambient store carries the per-source controller down through the async call chain,
// so safeFetch can abort the socket when the sweep gives up on that source — otherwise
// `Promise.race` returns a timeout to the caller while the request keeps running.
export const sourceDeadline = new AsyncLocalStorage();

function ambientSignal() {
  return sourceDeadline.getStore()?.signal;
}

/**
 * Merge the ambient per-source signal with a per-call controller.
 * Returns a cleanup function; the caller must run it in `finally`.
 */
function linkSignals(outer, controller) {
  if (!outer) return () => {};
  const abort = () => controller.abort(outer.reason);
  if (outer.aborted) {
    abort();
    return () => {};
  }
  outer.addEventListener('abort', abort, { once: true });
  return () => outer.removeEventListener('abort', abort);
}

export async function safeFetch(url, opts = {}) {
  const { timeout = 15000, retries = 1, headers = {} } = opts;
  let lastError;
  for (let i = 0; i <= retries; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`request aborted after ${timeout} ms`)), timeout);
    const unlink = linkSignals(ambientSignal(), controller);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Crucix/1.0', ...headers },
      });
      // The timer must survive the body read. Clearing it right after the headers
      // arrived meant a server that flushed headers and then stalled its body ran
      // past the configured timeout entirely — the abort no longer had a pending timer.
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const text = await res.text();
      try { return JSON.parse(text); } catch { return { rawText: text.slice(0, 500) }; }
    } catch (e) {
      // undici reports every transport problem as "fetch failed"; the actionable
      // detail (UND_ERR_CONNECT_TIMEOUT, ECONNRESET, …) sits on e.cause. Keep it,
      // otherwise a connect timeout is indistinguishable from a reset.
      const cause = e?.cause?.code || e?.cause?.message;
      lastError = cause && !String(e?.message || '').includes(cause)
        ? new Error(`${e.message} (${cause})`)
        : e;
      // A source-level abort will never succeed on retry.
      if (ambientSignal()?.aborted) break;
      // GDELT needs 5s between requests, others are fine with shorter delays
      if (i < retries) await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    } finally {
      clearTimeout(timer);
      unlink();
    }
  }
  return { error: lastError?.message || 'Unknown error', source: url };
}

export function ago(hours) {
  return new Date(Date.now() - hours * 3600000).toISOString();
}

// Read only the first `maxBytes` of a response, then drop the connection.
// OFAC's SDN export is ~122 MB but every field we need (Publish_Date,
// Record_Count) sits in the first kilobyte, so downloading it whole can never
// finish inside the per-source timeout.
export async function fetchHeadText(url, opts = {}) {
  const { timeout = 15000, maxBytes = 64 * 1024, headers = {} } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`request aborted after ${timeout} ms`)), timeout);
  const unlink = linkSignals(ambientSignal(), controller);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Crucix/1.0', ...headers },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!res.body) return (await res.text()).slice(0, maxBytes);

    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      total += value.byteLength;
    }
    // Stop the transfer instead of draining the rest of the file.
    await reader.cancel().catch(() => {});
    return Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8');
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

// safeFetch-compatible wrapper ({ rawText } / { error }) that reads only the head.
export async function safeFetchHead(url, opts = {}) {
  const { retries = 1, ...rest } = opts;
  let lastError;
  for (let i = 0; i <= retries; i++) {
    try {
      return { rawText: await fetchHeadText(url, rest) };
    } catch (e) {
      lastError = e;
      if (i < retries) await new Promise(r => setTimeout(r, 1000 * (i + 1)));
    }
  }
  return { error: lastError?.message || 'Unknown error', source: url };
}

export function today() {
  return new Date().toISOString().split('T')[0];
}

export function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().split('T')[0];
}
