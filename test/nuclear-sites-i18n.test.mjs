// Nuclear Watch panel — localized site names.
// The six Safecast sites are a fixed enumeration with established Chinese names, so the
// label is looked up rather than machine-translated. These tests guard the two failure
// modes that would not throw at runtime: a site missing from the locale (renders English
// inside a Chinese panel) and a renderer that bypasses the lookup.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const html = read('dashboard/public/jarvis.html');
const inject = read('dashboard/inject.mjs');
const safecast = read('apis/sources/safecast.mjs');
const en = JSON.parse(read('locales/en.json'));
const zh = JSON.parse(read('locales/zh.json'));

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/;

/** Keys of the NUCLEAR_SITES map, read from the collector so new sites cannot slip by. */
function collectorKeys() {
  const block = safecast.match(/const NUCLEAR_SITES = \{([\s\S]*?)\n\};/);
  assert.ok(block, 'NUCLEAR_SITES map not found in safecast.mjs');
  return [...block[1].matchAll(/^\s{2}(\w+):\s*\{/gm)].map((m) => m[1]);
}

// Each translation must follow Xinhua / China Atomic Energy Authority usage. Keeping the
// expected strings here makes an accidental rewording show up as a test failure.
const EXPECTED_ZH = {
  zaporizhzhia: '扎波罗热核电站（乌克兰）',
  chernobyl: '切尔诺贝利隔离区',
  bushehr: '布什尔核电站（伊朗）',
  yongbyon: '宁边核设施（朝鲜）',
  fukushima: '福岛第一核电站',
  dimona: '迪莫纳核基地（以色列）',
};

describe('nuclear site locale coverage', () => {
  it('covers every site the collector reports', () => {
    const keys = collectorKeys();
    assert.equal(keys.length, 6);
    assert.deepEqual(Object.keys(zh.nuclear.sites).sort(), keys.slice().sort());
    assert.deepEqual(Object.keys(en.nuclear.sites).sort(), keys.slice().sort());
  });

  it('uses the established Chinese names rather than a transliteration', () => {
    for (const [key, label] of Object.entries(EXPECTED_ZH)) {
      assert.equal(zh.nuclear.sites[key], label, `unexpected zh label for ${key}`);
    }
  });

  it('renders every zh label in Chinese characters', () => {
    for (const [key, label] of Object.entries(zh.nuclear.sites)) {
      assert.match(label, CJK, `${key} is not localized: ${label}`);
    }
  });
});

describe('nuclear site rendering', () => {
  it('passes the stable key through the synthesis step', () => {
    // `site` stays the upstream English label for archived runs and delta comparisons.
    assert.match(inject, /site: s\.site, key: s\.key, anom: s\.anomaly \|\| false/);
  });

  it('resolves the label through the locale, falling back to the upstream name', () => {
    assert.match(html, /function nukeName\(s\)\{/);
    assert.match(html, /return s\.key \? t\('nuclear\.sites\.' \+ s\.key, fallback\) : fallback;/);
  });

  it('never renders the raw English label in the panel or the map popups', () => {
    assert.match(html, /<span>\$\{escHtml\(nukeName\(s\)\)\}<\/span>/);
    assert.doesNotMatch(html, /<span>\$\{s\.site\}<\/span>/);
    assert.match(html, /popHead:nukeName\(n\)/);
    assert.match(html, /showPopup\(ev,nukeName\(n\)/);
  });

  it('localizes the popup subtitle instead of hardcoding it', () => {
    assert.match(html, /popMeta:t\('nuclear\.radiationMonitoring','Radiation Monitoring'\)/);
    assert.doesNotMatch(html, /popMeta:'Radiation Monitoring'/);
    assert.equal(zh.nuclear.radiationMonitoring, '辐射监测');
    assert.equal(en.nuclear.radiationMonitoring, 'Radiation Monitoring');
  });

  it('leaves the numeric reading and CPM unit untouched', () => {
    // Units are never translated and the value keeps its fixed decimal.
    assert.match(html, /\(s\.cpm\?\.toFixed\(1\)\|\|'--'\)\+' CPM'/);
    assert.match(html, /CPM: \$\{n\.cpm\?\.toFixed\(1\)\|\|'--'\}/);
  });
});
