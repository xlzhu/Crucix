// Simplified Chinese (zh) localization — regression tests
// Uses Node.js built-in test runner (node:test) — no extra dependencies
//
// Scope: locale key parity, placeholder consistency, English fallback,
// invalid-config handling, and the server-side API error string.

import { describe, it, beforeEach, afterEach } from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCALES = join(__dirname, '..', 'locales');

const load = (lang) => JSON.parse(readFileSync(join(LOCALES, `${lang}.json`), 'utf-8'));
const en = load('en');
const zh = load('zh');

// Flatten nested locale objects into dotted key paths.
const flatten = (obj, prefix = '', acc = {}) => {
  for (const key of Object.keys(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const value = obj[key];
    if (value && typeof value === 'object') {
      flatten(value, path, acc);
    } else {
      acc[path] = value;
    }
  }
  return acc;
};

const EN = flatten(en);
const ZH = flatten(zh);

// Keys intentionally left identical to English:
// data-source names, international units/acronyms, and the LLM JSON prompt.
const INTENTIONAL_ENGLISH = new Set([
  'boot.sourceGroup1', 'boot.sourceGroup2', 'boot.sourceGroup3',
  'boot.sourceGroup4', 'boot.sourceGroup5',
  'loading.sourceGroup1', 'loading.sourceGroup2', 'loading.sourceGroup3',
  'map.epaRadNet',
  'seismic.mag',
  'cyber.cvss',
  'bot.status.llm',
  'bot.status.enabled',
  'bot.brief.osint',
  'llm.systemPrompt',
]);

const placeholders = (text) => {
  const found = typeof text === 'string' ? text.match(/\{(\w+)\}/g) : null;
  return (found || []).map((p) => p.slice(1, -1)).sort();
};

const hasCJK = (text) => /[\u4e00-\u9fff]/.test(text);

// ─── Environment control ───
// getLanguage() reads process.env on every call, so tests mutate it directly.
let savedEnv;

beforeEach(() => {
  savedEnv = {
    CRUCIX_LANG: process.env.CRUCIX_LANG,
    LANGUAGE: process.env.LANGUAGE,
    LANG: process.env.LANG,
  };
});

afterEach(() => {
  for (const key of Object.keys(savedEnv)) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

const freshI18n = async () => import(`../lib/i18n.mjs?t=${Date.now()}${Math.random()}`);

// ─── Structure ───
describe('zh locale structure', () => {
  it('exposes the expected metadata', () => {
    assert.equal(zh.meta.code, 'zh');
    assert.equal(zh.meta.nativeName, '简体中文');
  });

  it('has exactly the same key set as en', () => {
    const missing = Object.keys(EN).filter((k) => !(k in ZH));
    const extra = Object.keys(ZH).filter((k) => !(k in EN));
    assert.deepEqual(missing, [], `zh is missing keys: ${missing.join(', ')}`);
    assert.deepEqual(extra, [], `zh has keys not present in en: ${extra.join(', ')}`);
  });

  it('has no empty or non-string values', () => {
    for (const [key, value] of Object.entries(ZH)) {
      assert.equal(typeof value, 'string', `${key} is not a string`);
      assert.notEqual(value.trim(), '', `${key} is empty`);
    }
  });

  it('keeps placeholder names identical to en', () => {
    for (const key of Object.keys(EN)) {
      assert.deepEqual(
        placeholders(ZH[key]),
        placeholders(EN[key]),
        `placeholder mismatch at ${key}`
      );
    }
  });

  it('translates every non-exempt key', () => {
    const untranslated = Object.keys(ZH).filter(
      (k) => ZH[k] === EN[k] && !INTENTIONAL_ENGLISH.has(k)
    );
    assert.deepEqual(untranslated, [], `untranslated keys: ${untranslated.join(', ')}`);
  });

  it('uses Chinese characters across all interface sections', () => {
    const sections = [
      'dashboard', 'boot', 'panels', 'layers', 'map', 'ideas', 'regions',
      'badges', 'delta', 'metrics', 'nuclear', 'seismic', 'cyber', 'space',
      'europe', 'popup', 'guide', 'loading', 'time', 'api',
      // Bot, alert and Discord sections are wired into the runtime modules now,
      // so a regression there is user-visible rather than dormant.
      'bot', 'alerts', 'discord',
    ];
    for (const section of sections) {
      const keys = Object.keys(ZH).filter((k) => k.startsWith(`${section}.`));
      assert.ok(keys.length > 0, `section ${section} has no keys`);
      const translated = keys.filter((k) => hasCJK(ZH[k]));
      assert.ok(
        translated.length > 0,
        `section ${section} has no Chinese text`
      );
    }
  });

  it('ships a fully translated signal guide', () => {
    assert.ok(Array.isArray(zh.guide.items), 'zh.guide.items must be an array');
    assert.equal(zh.guide.items.length, en.guide.items.length);
    for (const [i, item] of zh.guide.items.entries()) {
      for (const field of ['term', 'category', 'meaning', 'matters', 'notMeaning', 'example']) {
        assert.equal(typeof item[field], 'string', `guide.items[${i}].${field} missing`);
        assert.ok(item[field].trim().length > 0, `guide.items[${i}].${field} empty`);
      }
      assert.ok(hasCJK(item.meaning), `guide.items[${i}].meaning is not translated`);
      assert.ok(hasCJK(item.notMeaning), `guide.items[${i}].notMeaning is not translated`);
    }
  });
});

// ─── Runtime behaviour ───
describe('i18n runtime', () => {
  it('defaults to en when no language is configured', async () => {
    delete process.env.CRUCIX_LANG;
    delete process.env.LANGUAGE;
    delete process.env.LANG;
    const i18n = await freshI18n();
    assert.equal(i18n.getLanguage(), 'en');
  });

  it('resolves zh from CRUCIX_LANG, including region-suffixed values', async () => {
    process.env.CRUCIX_LANG = 'zh-CN';
    const i18n = await freshI18n();
    assert.equal(i18n.getLanguage(), 'zh');
    assert.equal(i18n.t('dashboard.title'), zh.dashboard.title);
  });

  it('gives CRUCIX_LANG priority over the system locale', async () => {
    process.env.CRUCIX_LANG = 'zh';
    process.env.LANG = 'en_US.UTF-8';
    const i18n = await freshI18n();
    assert.equal(i18n.getLanguage(), 'zh');
  });

  it('interpolates parameters in Chinese strings', async () => {
    process.env.CRUCIX_LANG = 'zh';
    const i18n = await freshI18n();
    assert.equal(i18n.t('boot.connecting', { count: 7 }), '正在连接 7 个 OSINT 数据源…');
    assert.equal(i18n.t('alerts.ruleBasedHeadlines.escalatingSignals', { count: 3 }), '3 项升级信号');
  });

  it('returns English for keys missing from the active locale', async () => {
    // fr.json predates the keys added for the zh release, so it exercises the fallback path.
    process.env.CRUCIX_LANG = 'fr';
    const i18n = await freshI18n();
    assert.equal(i18n.getLanguage(), 'fr');
    assert.equal(i18n.t('guide.title'), en.guide.title);
    assert.equal(i18n.t('dashboard.regimeChip'), en.dashboard.regimeChip);
  });

  it('falls back to en and warns on an unsupported CRUCIX_LANG', async () => {
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (msg) => warnings.push(String(msg));
    try {
      process.env.CRUCIX_LANG = 'qaa';
      const i18n = await freshI18n();
      assert.equal(i18n.getLanguage(), 'en');
      assert.equal(i18n.t('dashboard.title'), en.dashboard.title);
    } finally {
      console.warn = originalWarn;
    }
    const hit = warnings.find((w) => w.includes('Unsupported CRUCIX_LANG'));
    assert.ok(hit, `expected an unsupported-language warning, got: ${JSON.stringify(warnings)}`);
    assert.ok(hit.includes('qaa'), 'warning should echo the rejected value');
  });

  it('localizes the /api/data not-ready error', async () => {
    process.env.CRUCIX_LANG = 'zh';
    const i18n = await freshI18n();
    assert.equal(i18n.t('api.errors.noDataYet'), zh.api.errors.noDataYet);
    assert.notEqual(i18n.t('api.errors.noDataYet'), en.api.errors.noDataYet);

    process.env.CRUCIX_LANG = 'en';
    const i18nEn = await freshI18n();
    assert.equal(i18nEn.t('api.errors.noDataYet'), en.api.errors.noDataYet);
  });

  it('lists zh among the supported locales', async () => {
    process.env.CRUCIX_LANG = 'zh';
    const i18n = await freshI18n();
    const codes = i18n.getSupportedLocales().map((l) => l.code);
    assert.ok(codes.includes('zh'), `zh missing from ${codes.join(',')}`);
    const zhInfo = i18n.getSupportedLocales().find((l) => l.code === 'zh');
    assert.equal(zhInfo.nativeName, '简体中文');
  });
});

// ─── Front-end contract ───
describe('dashboard template', () => {
  const html = readFileSync(join(__dirname, '..', 'dashboard', 'public', 'jarvis.html'), 'utf-8');
  const loading = readFileSync(join(__dirname, '..', 'dashboard', 'public', 'loading.html'), 'utf-8');

  it('drives the signal guide from the locale payload', () => {
    assert.match(html, /L\.guide\.items|L\.guide && Array\.isArray\(L\.guide\.items\)/);
    assert.doesNotMatch(html, /term:'No Callsign'/);
  });

  it('reads every t() key that exists in the locale files', () => {
    const keys = [...html.matchAll(/(?<![A-Za-z0-9_$])t\('([a-zA-Z0-9_.]+)'/g)].map((m) => m[1]);
    assert.ok(keys.length > 90, `expected many localized keys, found ${keys.length}`);
    // Dynamic keys such as t('delta.'+x) appear as a trailing-dot prefix.
    const unknown = [...new Set(keys)].filter((k) => !k.endsWith('.') && !(k in EN));
    assert.deepEqual(unknown, [], `keys not defined in en.json: ${unknown.join(', ')}`);
  });

  it('parses the inline dashboard script without syntax errors', () => {
    const m = html.match(/<script>\n([\s\S]*)\n<\/script>/);
    assert.ok(m, 'inline script block not found');
    assert.doesNotThrow(() => new vm.Script(m[1]), 'dashboard inline script has a syntax error');
  });

  it('parses the inline loading-page script without syntax errors', () => {
    const m = loading.match(/<script>\n([\s\S]*)\n<\/script>/);
    assert.ok(m, 'inline script block not found');
    assert.doesNotThrow(() => new vm.Script(m[1]), 'loading inline script has a syntax error');
  });

  it('reads loading-page keys that exist in the locale files', () => {
    const keys = [...loading.matchAll(/(?<![A-Za-z0-9_$])t\('([a-zA-Z0-9_.]+)'/g)].map((m) => m[1]);
    assert.ok(keys.length > 10, `expected loading page keys, found ${keys.length}`);
    const unknown = [...new Set(keys)].filter((k) => !(k in EN));
    assert.deepEqual(unknown, [], `loading keys not defined in en.json: ${unknown.join(', ')}`);
  });
});
