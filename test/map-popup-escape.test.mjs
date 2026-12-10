// Map popup escaping (third review, §4 — known open item).
//
// showPopup() wrote its body straight into innerHTML. The body is built from upstream
// text in a dozen places (WHO summaries, NOAA headlines, Telegram posts, ACLED
// locations, EPA station fields), so an upstream string could become markup. The fix
// keeps the one intentional tag (<br>) and neutralises every other one at the sink.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');

function loadSafePopupHtml() {
  const start = HTML.indexOf('function safePopupHtml(html){');
  assert.ok(start > 0, 'safePopupHtml must exist');
  const end = HTML.indexOf('\n}', start) + 2;
  const ctx = vm.createContext({});
  vm.runInContext(HTML.slice(start, end), ctx);
  return ctx.safePopupHtml;
}

const safePopupHtml = loadSafePopupHtml();

describe('safePopupHtml', () => {
  it('keeps line breaks, which the callers rely on', () => {
    assert.equal(safePopupHtml('CPM: 42<br>Readings: 3'), 'CPM: 42<br>Readings: 3');
    assert.equal(safePopupHtml('a<br />b'), 'a<br />b');
  });

  it('neutralises injected elements', () => {
    assert.equal(
      safePopupHtml('<img src=x onerror=alert(1)>'),
      '&lt;img src=x onerror=alert(1)>',
    );
    assert.equal(safePopupHtml('<script>alert(1)</script>'), '&lt;script>alert(1)&lt;/script>');
  });

  it('neutralises a <br> that carries attributes', () => {
    // `<br onclick=...>` is not the plain tag the renderer uses, so it is escaped.
    assert.equal(safePopupHtml('<br onclick=alert(1)>'), '&lt;br onclick=alert(1)>');
  });

  it('handles empty and non-string input', () => {
    assert.equal(safePopupHtml(undefined), '');
    assert.equal(safePopupHtml(null), '');
    assert.equal(safePopupHtml(0), '0');
  });

  it('leaves plain text, including comparisons, readable', () => {
    assert.equal(safePopupHtml('5 < 6 and 7 > 4'), '5 &lt; 6 and 7 > 4');
  });
});

describe('the popup sinks go through it', () => {
  it('writes the body through safePopupHtml', () => {
    assert.match(HTML, /\.pp-text'\)\.innerHTML=safePopupHtml\(text\)/);
    assert.doesNotMatch(HTML, /\.pp-text'\)\.innerHTML=text\|\|''/);
  });

  it('escapes the 3D label, which is built as an HTML string', () => {
    assert.match(HTML, /\.pointLabel\(d => `<b>\$\{escHtml\(d\.popHead\|\|''\)\}<\/b><br>/);
  });

  it('keeps head and meta on textContent', () => {
    assert.match(HTML, /\.pp-head'\)\.textContent=head/);
    assert.match(HTML, /\.pp-meta'\)\.textContent=meta/);
  });
});
