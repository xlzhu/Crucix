// Map popups — localized labels for the point/ring layers.
//
// Two different kinds of English used to leak into a Chinese map:
//   1. UI copy written inline in jarvis.html ("Thermal Detection", "N in zone", "3h ago");
//   2. upstream constants rendered verbatim (chokepoint labels in ships.mjs, hotspot
//      regions in adsb.mjs, KiwiSDR zone names, NOAA severity, ACLED event types).
// (1) is fixed with normal t() lookups. (2) is a closed enumeration, so the locale entry
// is keyed by the English string itself and `geoName()` falls back to it when a value has
// no translation — the same reasoning as nuclear site names.
//
// These tests cover the failure modes that never throw at runtime: a popup that keeps a
// hardcoded string, and an upstream value added later with no locale entry.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { briefing as maritimeBriefing } from '../apis/sources/ships.mjs';
import { EVENT_TYPES } from '../apis/sources/acled.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const html = read('dashboard/public/jarvis.html');
const en = JSON.parse(read('locales/en.json'));
const zh = JSON.parse(read('locales/zh.json'));

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/;

// Provider abbreviations stay Latin in Chinese copy (WHO, FIRMS, ACLED, NOAA/NWS, EPA,
// RadNet, KiwiSDR, SDR). Their translated values still contain CJK except for the bare
// RadNet wordmark, so it is the only one exempted from the CJK assertion below.
const LATIN_ONLY_OK = new Set(['epaRadNet']);

describe('geo name locale coverage', () => {
  it('mirrors every group between zh and en', () => {
    assert.deepEqual(Object.keys(zh.geo).sort(), Object.keys(en.geo).sort());
    for (const group of Object.keys(zh.geo)) {
      assert.deepEqual(
        Object.keys(zh.geo[group]).sort(),
        Object.keys(en.geo[group]).sort(),
        `group "${group}" has different keys in zh and en`,
      );
    }
  });

  it('translates every mapped value instead of copying the English text', () => {
    for (const group of Object.keys(zh.geo)) {
      for (const [key, value] of Object.entries(zh.geo[group])) {
        assert.notEqual(value, key, `zh.geo.${group}."${key}" is untranslated`);
        assert.match(value, CJK, `zh.geo.${group}."${key}" has no Chinese characters`);
      }
    }
  });

  it('covers the chokepoint labels and notes defined in ships.mjs', async () => {
    const { chokepoints } = await maritimeBriefing();
    const labels = Object.values(chokepoints).map((c) => c.label);
    const notes = Object.values(chokepoints).map((c) => c.note);
    assert.equal(labels.length, 9);

    for (const label of labels) {
      assert.ok(label in zh.geo.chokepoints, `missing zh.geo.chokepoints."${label}"`);
    }
    for (const note of notes) {
      assert.ok(note in zh.geo.chokepointNotes, `missing zh.geo.chokepointNotes."${note}"`);
    }
  });

  it('covers every ACLED event type', () => {
    assert.equal(EVENT_TYPES.length, 6);
    for (const type of EVENT_TYPES) {
      assert.ok(type in zh.geo.acled, `missing zh.geo.acled."${type}"`);
    }
  });

  it('covers the NOAA severity scale the collector filters on', () => {
    // noaa.mjs queries severity=Extreme,Severe and stores whatever upstream returns.
    for (const level of ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown']) {
      assert.ok(level in zh.geo.severity, `missing zh.geo.severity."${level}"`);
    }
  });

  it('covers the hotspot regions used by the air and SDR layers', () => {
    for (const region of ['Middle East', 'Taiwan Strait', 'Ukraine / Eastern Europe', 'Sahel / West Africa']) {
      assert.ok(region in zh.geo.regions, `missing zh.geo.regions."${region}"`);
    }
  });
});

describe('map popup rendering', () => {
  it('resolves upstream names through geoName with an English fallback', () => {
    assert.match(html, /function geoName\(group, name\)\{/);
    assert.match(html, /return t\('geo\.' \+ group \+ '\.' \+ name, name\);/);
  });

  it('leaves no hardcoded popup headline or subtitle behind', () => {
    // popHead/popMeta must be a t()/geoName() call or data. The one remaining literal is
    // the NOAA/NWS provider prefix, which is an institution name, not UI copy.
    const literals = [...html.matchAll(/\bpop(?:Head|Meta):\s*'([^']*)'/g)].map((m) => m[1]);
    for (const literal of literals) {
      assert.match(literal, /^NOAA\/NWS · $/, `hardcoded popup label: "${literal}"`);
    }
    assert.doesNotMatch(html, /showPopup\(ev,'/);
  });

  it('drops the English suffix trimming that made no sense once localized', () => {
    // `.replace(' Region','')` produced "Ukraine" from "Ukraine Region"; Chinese labels are
    // already short, so the map label uses geoName() directly.
    assert.doesNotMatch(html, /replace\(' Region',''\)/);
  });

  it('localizes the air, thermal, SDR, EPA and space popup bodies', () => {
    assert.match(html, /t\('popup\.airTracked','\{n\} aircraft tracked'\)/);
    assert.match(html, /t\('popup\.inZone','\{n\} in zone'\)/);
    assert.match(html, /t\('popup\.state','State'\)/);
    assert.match(html, /t\('popup\.coordinates','Lat \{lat\}° · Lon \{lon\}°'\)/);
    assert.match(html, /t\('popup\.spaceStationApprox','Space Station \(approx\.\)'\)/);
  });

  it('keeps the flat map wording in step with the globe popups', () => {
    // Both renderers draw the same layers from the same payload; the flat map used to
    // print a bare number plus "aircraft" while the globe printed a full sentence.
    assert.match(html, /\$\{t\('popup\.airTracked','\{n\} aircraft tracked'\)\.replace\('\{n\}', a\.total\)\}/);
    assert.match(html, /\$\{t\('popup\.zone','Zone'\)\}: \$\{geoName\('regions', z\.region\)\}/);
  });

  it('keeps the thermal loop variable off the translate helper', () => {
    // `D.thermal.forEach(t => ...)` shadowed t(), which is why that popup stayed English.
    assert.doesNotMatch(html, /D\.thermal\.forEach\(t=>/);
    assert.match(html, /D\.thermal\.forEach\(th=>/);
  });

  it('renders relative age through the locale', () => {
    // The English text may only survive as the t() fallback argument.
    assert.doesNotMatch(html, /return 'just now'/);
    assert.doesNotMatch(html, /\+\s*'h ago'/);
    assert.match(html, /t\('time\.justNow','just now'\)/);
    assert.match(html, /t\('time\.hoursAgo','\{hours\}h ago'\)/);
    assert.match(html, /t\('time\.daysAgo','\{days\}d ago'\)/);
  });
});

describe('popup key coverage', () => {
  it('mirrors every popup key between zh and en', () => {
    assert.deepEqual(Object.keys(zh.popup).sort(), Object.keys(en.popup).sort());
  });

  it('translates every popup string that is not a provider name', () => {
    for (const [key, value] of Object.entries(zh.popup)) {
      if (LATIN_ONLY_OK.has(key)) continue;
      assert.match(value, CJK, `zh.popup.${key} is not localized: ${value}`);
    }
  });

  it('keeps the same placeholders in both locales', () => {
    const slots = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(zh.popup)) {
      assert.deepEqual(slots(zh.popup[key]), slots(en.popup[key]), `placeholder mismatch in popup.${key}`);
    }
  });
});
