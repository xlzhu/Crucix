import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');
const en = JSON.parse(readFileSync(join(ROOT, 'locales/en.json'), 'utf8'));
const zh = JSON.parse(readFileSync(join(ROOT, 'locales/zh.json'), 'utf8'));

describe('translated content in the dashboard', () => {
  it('picks the translated field only in the zh interface', () => {
    assert.match(html, /const LANG = window\.__CRUCIX_LANG__ \|\| 'en';/);
    assert.match(html, /function hasZh\(item,field\)\{return LANG==='zh'&&!!item&&!!item\[field\+'Zh'\];\}/);
  });

  it('renders the ticker and OSINT cards from the translated text with a language-aware cut', () => {
    assert.match(html, /const zh=hasZh\(n,'headline'\);/);
    assert.match(html, /const shown=zh\?cut\(n\.headlineZh,60\):cut\(full,100\);/);
    assert.match(html, /const shown=zh\?cut\(p\.textZh,96\):cut\(full,160\);/);
  });

  // F08 — the docs promise the 译 toggle shows the untouched original. It used to
  // read the 100/160-character display field, so the "original" was already cut.
  it('feeds the 译 toggle the full source text, not the display field', () => {
    assert.match(html, /const full=cleanText\(n\.headlineFull\|\|n\.headline\|\|''\);/);
    assert.match(html, /const full=cleanText\(p\.textFull\|\|p\.text\|\|''\);/);
    assert.match(html, /const orig=full;/);
    assert.doesNotMatch(html, /const orig=cut\(cleanText\(/);
    // Long posts scroll inside the card instead of stretching the ticker.
    assert.match(html, /classList\.toggle\('is-full', showOrig\)/);
    assert.match(html, /\.tk-head\.is-full\{max-height:132px;overflow-y:auto/);
  });

  it('marks machine translations and lets the reader switch back to the source', () => {
    assert.match(html, /class="tk-mt"/);
    assert.match(html, /data-zh="/);
    assert.match(html, /data-orig="/);
    assert.match(html, /classList\.toggle\('show-orig'\)/);
    // The badge must not trigger the card's "open article" handler.
    const badgeHandler = html.indexOf("const mt=e.target.closest('.tk-mt');");
    const cardHandler = html.indexOf("const card=e.target.closest('.tk-card[data-url]');");
    assert.ok(badgeHandler > 0 && badgeHandler < cardHandler, 'badge handler must run before the card handler');
    assert.match(html, /e\.stopPropagation\(\);/);
  });

  it('escapes feed text and model output instead of injecting raw HTML', () => {
    assert.match(html, /function escHtml\(v\)/);
    assert.match(html, /<div class="tk-head">\$\{escHtml\(shown\)\}<\/div>/);
    // No template may insert cleanText() output directly any more.
    assert.doesNotMatch(html, /<div class="tk-head">\$\{cleanText\(/);
  });

  it('patches translations in place and ignores stale rounds', () => {
    assert.match(html, /function applyTranslations\(items\)/);
    assert.match(html, /msg\.type === 'translations'/);
    assert.match(html, /msg\.roundId === D\.meta\.timestamp/);
    assert.match(html, /const field=m\[1\]==='who'\?'titleZh':\(m\[1\]==='news'\?'headlineZh':'textZh'\);/);
  });

  it('re-renders only the two affected panels when translations arrive', () => {
    const branch = html.slice(html.indexOf("msg.type === 'translations'"), html.indexOf("} else if", html.indexOf("msg.type === 'translations'")));
    assert.match(branch, /renderLower\(\)/);
    assert.match(branch, /renderRight\(\)/);
    assert.doesNotMatch(branch, /reinit\(\)|plotMarkers\(\)/);
  });

  it('shows a fallback marker when the translation failed', () => {
    assert.match(html, /translationStatus==='fallback'/);
    assert.match(html, /badges\.mtFailed/);
  });

  it('defines the badge strings in both locales', () => {
    for (const key of ['mt', 'mtHint', 'mtFailed', 'mtRaw']) {
      assert.equal(typeof en.badges[key], 'string', `en.badges.${key} missing`);
      assert.equal(typeof zh.badges[key], 'string', `zh.badges.${key} missing`);
      assert.notEqual(en.badges[key], zh.badges[key], `badges.${key} is untranslated`);
    }
    assert.equal(zh.badges.mt, '译');
  });
});
