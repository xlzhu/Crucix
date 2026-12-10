import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { fetchConditional, parseRetryAfterMs } from '../apis/utils/fetch-conditional.mjs';

const SENTINEL = 'AIHOT-SENTINEL-fetch-conditional';

function stub(handler) {
  return new Promise(resolve => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}/x`,
      close: () => new Promise(r => server.close(r)),
    }));
  });
}

test('A2-01 200 ok 返回 status/headers/body 三件套', async () => {
  const s = await stub((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json', 'ETag': 'W/"abc"' });
    res.end(JSON.stringify({ schemaVersion: 1, marker: SENTINEL }));
  });
  try {
    const r = await fetchConditional(s.url, { timeoutMs: 1000 });
    assert.equal(r.status, 200);
    assert.equal(r.category, 'ok');
    assert.equal(r.ok, true);
    assert.equal(r.headers.get('etag'), 'W/"abc"');
    assert.deepEqual(JSON.parse(r.body), { schemaVersion: 1, marker: SENTINEL });
  } finally { await s.close(); }
});

test('A2-02 304 空正文不算失败', async () => {
  const s = await stub((req, res) => { res.writeHead(304); res.end(); });
  try {
    const r = await fetchConditional(s.url, { timeoutMs: 1000, etag: 'W/"abc"' });
    assert.equal(r.status, 304);
    assert.equal(r.category, 'not-modified');
    assert.equal(r.ok, true);
    assert.equal(r.body, '');
  } finally { await s.close(); }
});

test('A2-03 429 带 Retry-After 秒数，fail fast 不重试', async () => {
  let hits = 0;
  const s = await stub((req, res) => {
    hits += 1;
    res.writeHead(429, { 'Retry-After': '30', 'Content-Type': 'application/problem+json' });
    res.end(JSON.stringify({ title: 'rate limited' }));
  });
  try {
    const r = await fetchConditional(s.url, { timeoutMs: 1000 });
    assert.equal(r.status, 429);
    assert.equal(r.category, 'rate-limited');
    assert.equal(r.retryAfterMs, 30000);
    assert.equal(hits, 1, '429 不得在本层重试');
  } finally { await s.close(); }
});

test('A2-04 5xx 归类 upstream-error', async () => {
  const s = await stub((req, res) => { res.writeHead(503); res.end('down'); });
  try {
    const r = await fetchConditional(s.url, { timeoutMs: 1000 });
    assert.equal(r.status, 503);
    assert.equal(r.category, 'upstream-error');
    assert.equal(r.ok, false);
  } finally { await s.close(); }
});

test('A2-05 566/567 保留 requestId（头或 Problem JSON）', async () => {
  const s1 = await stub((req, res) => {
    res.writeHead(566, { 'x-request-id': 'REQ-FROM-HEADER' });
    res.end('blocked');
  });
  const s2 = await stub((req, res) => {
    res.writeHead(567, { 'Content-Type': 'application/problem+json' });
    res.end(JSON.stringify({ requestId: 'REQ-FROM-BODY' }));
  });
  try {
    const a = await fetchConditional(s1.url, { timeoutMs: 1000 });
    assert.equal(a.category, 'edge-blocked');
    assert.equal(a.requestId, 'REQ-FROM-HEADER');
    const b = await fetchConditional(s2.url, { timeoutMs: 1000 });
    assert.equal(b.category, 'edge-blocked');
    assert.equal(b.requestId, 'REQ-FROM-BODY');
  } finally { await s1.close(); await s2.close(); }
});

test('A2-06 超时归类 timeout 且可取消 socket', async () => {
  // 服务端 1500ms 后才返回，配合 80ms 超时与 800ms 容差（与 fetch-timeout/aihot-budget 统一），
  // 即使在极端并行 CPU 负载下也不易因定时器抖动误报，且仍严格证明在 body 到达前中止。
  const s = await stub((req, res) => { setTimeout(() => { if (!res.writableEnded) { res.writeHead(200); res.end('late'); } }, 1500).unref?.(); });
  try {
    const t0 = Date.now();
    const r = await fetchConditional(s.url, { timeoutMs: 80 });
    assert.equal(r.status, null);
    assert.equal(r.category, 'timeout');
    assert.ok(Date.now() - t0 < 800, '超时应在 body 到达前返回（< 800ms vs 1500ms 上游延迟）');
  } finally { await s.close(); }
});

test('A2-07 慢 body 时外部 AbortSignal 生效（预算取消）', async () => {
  const s = await stub((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.write('partial');
    // 故意不结束 body，等待客户端取消
  });
  try {
    const ctrl = new AbortController();
    const p = fetchConditional(s.url, { timeoutMs: 5000, signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 90);
    const r = await p;
    assert.equal(r.category, 'aborted');
    assert.equal(r.status, null);
  } finally { await s.close(); }
});

test('A2-08 非 JSON 正文按原始文本返回，不在此层解析', async () => {
  const s = await stub((req, res) => { res.writeHead(200); res.end(SENTINEL); });
  try {
    const r = await fetchConditional(s.url, { timeoutMs: 1000 });
    assert.equal(r.body, SENTINEL);
    assert.equal(r.category, 'ok');
  } finally { await s.close(); }
});

test('A2-09 UA/压缩头/If-None-Match 原样发出', async () => {
  let seen;
  const s = await stub((req, res) => {
    seen = req.headers;
    res.writeHead(304); res.end();
  });
  try {
    await fetchConditional(s.url, { timeoutMs: 1000, etag: 'W/"exact-etag"', actor: 'uuid-1234' });
    assert.equal(seen['user-agent'], 'aihot-api/2.0.0 aihot-actor/uuid-1234');
    assert.match(seen['accept-encoding'], /gzip/);
    assert.equal(seen['if-none-match'], 'W/"exact-etag"');
  } finally { await s.close(); }
});

test('A2-10 gzip 透明解压：服务端 gzip 时 res.text() 得到明文（含手动 Accept-Encoding）', async () => {
  const s = await stub((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' });
    res.end(gzipSync(Buffer.from(JSON.stringify({ marker: SENTINEL }))));
  });
  try {
    const auto = await fetchConditional(s.url, { timeoutMs: 1000 });
    assert.equal(JSON.parse(auto.body).marker, SENTINEL);
    // 手动设置 Accept-Encoding 也不得破坏 undici 默认透明解压（P2-3）
    const manual = await fetchConditional(s.url, { timeoutMs: 1000, headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(JSON.parse(manual.body).marker, SENTINEL);
  } finally { await s.close(); }
});

test('A2-11 parseRetryAfterMs 双格式与保守回退', () => {
  const now = Date.UTC(2026, 9, 21, 10, 0, 0); // 月份从 0 起：9 = 10 月，与下方 HTTP-date 一致
  assert.equal(parseRetryAfterMs('30', now), 30000);
  assert.equal(parseRetryAfterMs(' 5 ', now), 5000);
  assert.equal(parseRetryAfterMs('Wed, 21 Oct 2026 10:01:05 GMT', now), 65000);
  assert.equal(parseRetryAfterMs('garbage', now), null);
  assert.equal(parseRetryAfterMs(null, now), null);
  assert.equal(parseRetryAfterMs('-3', now), null, '负数不是合法 delta-seconds');
});
