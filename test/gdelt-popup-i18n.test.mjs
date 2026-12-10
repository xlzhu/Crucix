// GDELT map popups — localized titles and units.
//
// The steel-blue event layer renders in two places (3D globe + flat map) and both
// used to hardcode "GDELT Event" / "N reports" / "Global event detection". In the
// Chinese build those strings survived the locale switch even though the legend
// item was already translated, which is the kind of gap no runtime error reports.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const html = read('dashboard/public/jarvis.html');
const en = JSON.parse(read('locales/en.json'));
const zh = JSON.parse(read('locales/zh.json'));

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/;

describe('GDELT popup locale coverage', () => {
  it('defines every key the popups ask for, in both languages', () => {
    for (const key of ['gdeltEvent', 'gdeltReports', 'gdeltGeneric']) {
      assert.equal(typeof zh.map[key], 'string', `zh.map.${key} missing`);
      assert.equal(typeof en.map[key], 'string', `en.map.${key} missing`);
    }
  });

  it('keeps the report count placeholder in both languages', () => {
    assert.match(zh.map.gdeltReports, /\{n\}/);
    assert.match(en.map.gdeltReports, /\{n\}/);
  });

  it('translates the strings rather than copying the English ones', () => {
    assert.equal(zh.map.gdeltEvent, 'GDELT 事件');
    assert.equal(zh.map.gdeltReports, '{n} 篇报道');
    assert.equal(zh.map.gdeltGeneric, '全球事件检测');
    assert.match(zh.map.gdeltGeneric, CJK);
    assert.equal(en.map.gdeltReports, '{n} reports');
  });
});

describe('GDELT popup rendering', () => {
  it('localizes the globe popup instead of hardcoding it', () => {
    assert.match(html, /popHead:t\('map\.gdeltEvent','GDELT Event'\)/);
    assert.match(html, /popMeta:t\('map\.gdeltReports','\{n\} reports'\)\.replace\('\{n\}', g\.count\)/);
    assert.match(html, /popText:g\.name\|\|t\('map\.gdeltGeneric','Global event detection'\)/);
  });

  it('localizes the flat-map popup too', () => {
    assert.match(html, /showPopup\(ev,t\('map\.gdeltEvent','GDELT Event'\),g\.name\|\|''/);
    assert.match(html, /GDELT · \$\{t\('map\.gdeltReports','\{n\} reports'\)\.replace\('\{n\}', g\.count\)\}/);
  });

  it('leaves no hardcoded English copy for this layer', () => {
    assert.doesNotMatch(html, /popHead:'GDELT Event'/);
    assert.doesNotMatch(html, /showPopup\(ev,'GDELT Event'/);
    assert.doesNotMatch(html, /g\.count\+' reports'/);
    assert.doesNotMatch(html, /g\.name\|\|'Global event detection'/);
  });

  it('keeps the legend entry driven by the same key', () => {
    assert.match(html, /t\('map\.gdeltEvent','GDELT Event'\)\}/);
  });
});
