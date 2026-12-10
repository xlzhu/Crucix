// OFAC head-read regression guard
//
// The SDN exports are ~122 MB; downloading them whole can never finish inside the
// 30s per-source budget. These tests pin two properties:
//   1. fetchHeadText reads at most `maxBytes` and cancels the rest of the body.
//   2. ofac.briefing() issues exactly two requests (it used to fetch the advanced
//      export twice) and still parses the metadata it documents.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fetchHeadText, safeFetchHead } from '../apis/utils/fetch.mjs';

const SDN_XML = `<?xml version="1.0" standalone="yes"?>
<sdnList><publshInformation>
    <Publish_Date>10/28/2026</Publish_Date>
    <Record_Count>19484</Record_Count>
</publshInformation>
<sdnEntry><uid>36</uid><lastName>AEROCARIBBEAN AIRLINES</lastName><sdnType>Entity</sdnType>
<programList><program>CUBA</program></programList></sdnEntry>
<sdnEntry><uid>173</uid><lastName>ANGLO-CARIBBEAN CO., LTD.</lastName><sdnType>Entity</sdnType>
<programList><program>CUBA</program></programList></sdnEntry>
</sdnList>`;

const SDN_ADVANCED_XML = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<Sanctions Version="3"><DateOfIssue CalendarTypeID="1">
    <Year>2026</Year>
    <Month>10</Month>
    <Day>28</Day>
</DateOfIssue><ReferenceValueSets><AliasTypeValues>
<AliasType ID="1400">A.K.A.</AliasType>
</AliasTypeValues></ReferenceValueSets></Sanctions>`;

describe('fetchHeadText', () => {
  let server;
  let baseUrl;
  let bytesServed;

  before(async () => {
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      // Stream far more than any caller should read: 4 MB in 64 KB chunks.
      const chunk = 'x'.repeat(64 * 1024);
      let sent = 0;
      const pump = () => {
        while (sent < 4 * 1024 * 1024) {
          sent += chunk.length;
          bytesServed += chunk.length;
          if (!res.write(chunk)) return res.once('drain', pump);
        }
        res.end();
      };
      pump();
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => server?.close());

  it('stops reading at maxBytes instead of draining the file', async () => {
    bytesServed = 0;
    const text = await fetchHeadText(`${baseUrl}/big.xml`, { maxBytes: 4096, timeout: 10000 });
    assert.equal(text.length, 4096);
    // The response is 4 MB; a full read would have served all of it.
    assert.ok(bytesServed < 4 * 1024 * 1024, `server pushed the whole file (${bytesServed} bytes)`);
  });

  it('honours the timeout when the server stalls', async () => {
    const stalled = http.createServer(() => { /* never respond */ });
    await new Promise((r) => stalled.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${stalled.address().port}/hang`;
    const started = Date.now();
    await assert.rejects(() => fetchHeadText(url, { timeout: 300, retries: 0 }), /abort/i);
    assert.ok(Date.now() - started < 5000, 'timeout was not applied');
    stalled.close();
  });

  it('reports HTTP errors through safeFetchHead without throwing', async () => {
    const failing = http.createServer((req, res) => { res.writeHead(503); res.end('nope'); });
    await new Promise((r) => failing.listen(0, '127.0.0.1', r));
    const result = await safeFetchHead(`http://127.0.0.1:${failing.address().port}/x`, { retries: 0 });
    assert.match(result.error, /HTTP 503/);
    failing.close();
  });
});

describe('ofac briefing', () => {
  let ofac;
  const calls = [];

  before(async () => {
    // Hermetic: the module resolves globalThis.fetch at call time.
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      const body = String(url).includes('ADVANCED') ? SDN_ADVANCED_XML : SDN_XML;
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    };
    ofac = await import('../apis/sources/ofac.mjs');
  });

  after(() => { delete globalThis.fetch; });

  it('issues two requests, not three (the advanced export is not re-fetched)', async () => {
    calls.length = 0;
    await ofac.briefing();
    assert.equal(calls.length, 2, `expected 2 requests, got ${calls.length}: ${calls.join(', ')}`);
    const advanced = calls.filter((u) => u.includes('ADVANCED'));
    assert.equal(advanced.length, 1);
  });

  it('parses publish date and record count from the SDN header', async () => {
    const data = await ofac.briefing();
    assert.equal(data.lastUpdated, '10/28/2026');
    assert.equal(data.sdnList.publishDate, '10/28/2026');
    assert.equal(data.sdnList.recordCount, 19484);
    assert.equal(data.sdnList.dataAvailable, true);
  });

  it('falls back to DateOfIssue for the schema-v3 advanced export', async () => {
    const data = await ofac.briefing();
    // ADVANCED has no <Publish_Date>; without the fallback this was always null.
    assert.equal(data.advancedList.publishDate, '10/28/2026');
  });

  it('extracts sample entries from the SDN head', async () => {
    const data = await ofac.briefing();
    const names = data.sampleEntries.map((e) => e.name);
    assert.deepEqual(names, ['AEROCARIBBEAN AIRLINES', 'ANGLO-CARIBBEAN CO., LTD.']);
  });

  it('degrades to error fields when the export is unreachable', async () => {
    globalThis.fetch = async () => { throw new Error('ECONNREFUSED'); };
    const data = await ofac.briefing();
    assert.equal(data.sdnList.dataAvailable, false);
    assert.equal(data.lastUpdated, 'unknown');
    assert.deepEqual(data.sampleEntries, []);
    globalThis.fetch = async (url) => {
      const body = String(url).includes('ADVANCED') ? SDN_ADVANCED_XML : SDN_XML;
      return new Response(body, { status: 200 });
    };
  });
});
