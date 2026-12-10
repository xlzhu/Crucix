// Flat-map refresh on live data (fourth review, F22).
//
// applyRound() -> reinit() -> plotMarkers() only touches the 3D globe. A browser that
// stays in flat mode (low-power devices, mobile, or a failed WebGL init) keeps the
// previous round's dots, labels and click callbacks while every panel around them
// has moved on. This test executes the real page functions in a VM with a chainable
// d3 stub, so it checks marker *content* across two rounds rather than looking for
// a function name in the source.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');

function slice(startMark, endMark) {
  const start = HTML.indexOf(startMark);
  const end = HTML.indexOf(endMark, start + 1);
  assert.ok(start > 0 && end > start, `block markers moved: ${startMark} — update this test`);
  return HTML.slice(start, end);
}

const REINIT_BLOCK = () => slice('function refreshMapData(){', '// === SSE: Live Updates from Server ===');
const FLAT_BLOCK = () => slice('function plotFlatMarkers(){', '// Update setRegion for flat mode');

function chainable(state) {
  const node = {
    append: () => node,
    attr: () => node,
    style: () => node,
    on: () => node,
    datum: () => node,
    call: () => node,
    selectAll: (s) => { state.selectAll.push(s); return node; },
    remove: () => { state.removes += 1; return node; },
    text: (v) => { state.texts.push(v); return node; },
    node: () => ({}),
  };
  return node;
}

function makeD3(state) {
  return {
    zoomTransform: () => ({ k: 1 }),
    geoInterpolate: () => (() => [10, 10]),
    zoomIdentity: {},
    select: () => chainable(state),
    geoNaturalEarth1: () => ({ fitSize: () => ({ translate: () => () => [1, 2] }) }),
    geoPath: () => (() => ''),
    geoGraticule: () => (() => ({})),
  };
}

function fixture(total = 120) {
  return {
    air: [{ region: 'Middle East', total, noCallsign: 3, highAlt: 2, top: [['A', 1]] }],
    thermal: [{ region: 'Sahel', fires: [{ lat: 12, lon: 4, frp: 18 }] }],
    chokepoints: [{ lon: 56, lat: 26, label: 'Strait of Hormuz', note: 'busy' }],
    nuke: [{ site: 'Zaporizhzhia', key: 'zaporizhzhia', n: 5, cpm: 42, anom: false }],
    sdr: { zones: [{ region: 'Europe', receivers: [{ name: 'R1', lat: 50, lon: 10 }] }] },
    tg: { urgent: [{ text: 'urgent post', channel: 'chan', views: 12 }] },
    who: [{ title: 'WHO bulletin', summary: 'summary' }],
    news: [{ lat: 10, lon: 20, title: 'headline', source: 'Reuters', region: 'Gulf' }],
    noaa: { alerts: [] },
    epa: { stations: [] },
    space: { stationPositions: [] },
    gdelt: { geoPoints: [] },
    acled: { deadliestEvents: [] },
  };
}

function makeFlatContext(data) {
  const state = { texts: [], selectAll: [], removes: 0 };
  const flatG = chainable(state);
  const ctx = vm.createContext({
    D: data,
    flatG,
    flatSvg: { node: () => ({}) },
    flatProjection: () => [100, 100],
    flatPath: () => '',
    flightsVisible: true,
    d3: makeD3(state),
    showPopup: () => {},
    t: (_key, fallback) => fallback ?? _key,
    geoName: (_group, name) => name ?? '',
    nukeName: (n) => n.site || '',
    escHtml: (s) => s,
    cleanText: (s) => s,
    hasZh: () => false,
  });
  vm.runInContext(FLAT_BLOCK(), ctx);
  return { ctx, state, flatG };
}

describe('F22 · reinit refreshes the active map mode', () => {
  it('replots the flat map when the page is in 2D mode', () => {
    const calls = { flat: 0, globe: 0, panels: 0 };
    const ctx = vm.createContext({
      D: fixture(),
      isFlat: true,
      globe: null,
      flatSvg: {},
      flatProjection: () => [1, 2],
      renderTopbar: () => { calls.panels += 1; },
      renderLeftRail: () => { calls.panels += 1; },
      renderLower: () => { calls.panels += 1; },
      renderRight: () => { calls.panels += 1; },
      plotMarkers: () => { calls.globe += 1; },
      plotFlatMarkers: () => { calls.flat += 1; },
    });
    vm.runInContext(REINIT_BLOCK(), ctx);
    ctx.reinit();

    assert.equal(calls.panels, 4, 'the four panels still render');
    assert.equal(calls.flat, 1, '2D markers must be redrawn on a data refresh');
    assert.equal(calls.globe, 0, 'the 3D globe is not active in flat mode');
  });

  it('keeps using the globe when flat mode is off', () => {
    const calls = { flat: 0, globe: 0 };
    const ctx = vm.createContext({
      D: fixture(), isFlat: false, globe: {}, flatSvg: null, flatProjection: null,
      renderTopbar: () => {}, renderLeftRail: () => {}, renderLower: () => {}, renderRight: () => {},
      plotMarkers: () => { calls.globe += 1; },
      plotFlatMarkers: () => { calls.flat += 1; },
    });
    vm.runInContext(REINIT_BLOCK(), ctx);
    ctx.reinit();
    assert.equal(calls.globe, 1);
    assert.equal(calls.flat, 0);
  });

  it('defers flat markers until the basemap is ready', () => {
    const calls = { flat: 0 };
    const ctx = vm.createContext({
      D: fixture(), isFlat: true, globe: null, flatSvg: null, flatProjection: null,
      renderTopbar: () => {}, renderLeftRail: () => {}, renderLower: () => {}, renderRight: () => {},
      plotMarkers: () => {}, plotFlatMarkers: () => { calls.flat += 1; },
    });
    vm.runInContext(REINIT_BLOCK(), ctx);
    ctx.reinit();
    assert.equal(calls.flat, 0, 'no SVG yet — drawFlatMap() will call it when the basemap lands');
  });
});

describe('F22 · flat markers reflect the latest round', () => {
  it('removes the previous markers and reads the new round values', () => {
    const { ctx, state } = makeFlatContext(fixture(120));
    ctx.plotFlatMarkers();
    assert.ok(state.texts.some(v => String(v).includes('Middle East 120')),
      `first round labels missing: ${JSON.stringify(state.texts)}`);

    assert.ok(state.selectAll.includes('g.markers'), 'stale marker group is removed before redraw');
    assert.ok(state.selectAll.includes('g.corridors-layer'), 'stale corridor layer is removed too');
    assert.ok(state.removes >= 2);

    // A full sweep lands: same page, new data object, same map mode.
    ctx.D = fixture(310);
    ctx.plotFlatMarkers();
    assert.ok(state.texts.some(v => String(v).includes('Middle East 310')),
      'the flat map is still showing the previous round');
  });

  it('does not throw when the flat basemap has not loaded yet', () => {
    const { ctx } = makeFlatContext(fixture());
    ctx.flatG = null;
    ctx.flatProjection = null;
    assert.doesNotThrow(() => ctx.plotFlatMarkers());
  });
});
