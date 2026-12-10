// Safecast — Global radiation monitoring (150M+ readings)
// No auth required. CC0 public domain. Citizen-science network.

import { safeFetch } from '../utils/fetch.mjs';

const BASE = 'https://api.safecast.org';

// Get recent measurements in an area
export async function getMeasurements(opts = {}) {
  const {
    latitude = null,
    longitude = null,
    distance = 100, // km
    limit = 50,
    since = null,
  } = opts;

  const params = new URLSearchParams({ limit: String(limit) });
  if (latitude && longitude) {
    params.set('latitude', String(latitude));
    params.set('longitude', String(longitude));
    params.set('distance', String(distance * 1000)); // meters
  }
  if (since) params.set('since', since);

  return safeFetch(`${BASE}/measurements.json?${params}`);
}

// Key nuclear sites to monitor
const NUCLEAR_SITES = {
  zaporizhzhia: { lat: 47.51, lon: 34.58, label: 'Zaporizhzhia NPP (Ukraine)', radius: 100 },
  chernobyl: { lat: 51.39, lon: 30.1, label: 'Chernobyl Exclusion Zone', radius: 50 },
  bushehr: { lat: 28.83, lon: 50.89, label: 'Bushehr NPP (Iran)', radius: 100 },
  yongbyon: { lat: 39.8, lon: 125.75, label: 'Yongbyon (North Korea)', radius: 100 },
  fukushima: { lat: 37.42, lon: 141.03, label: 'Fukushima Daiichi', radius: 50 },
  dimona: { lat: 31.0, lon: 35.15, label: 'Dimona (Israel)', radius: 100 },
};

// Briefing — check radiation levels near key nuclear sites
export async function briefing() {
  const results = await Promise.all(
    Object.entries(NUCLEAR_SITES).map(async ([key, site]) => {
      const data = await getMeasurements({
        latitude: site.lat,
        longitude: site.lon,
        distance: site.radius,
        limit: 10,
      });

      // safeFetch reports transport and HTTP errors as `{ error }` and a body that is
      // not JSON as `{ rawText }`. Neither is an empty measurement list: collapsing
      // them into "0 readings, not anomalous" turned an outage into a clean bill of
      // health for every site at once.
      const failed = !Array.isArray(data);
      const measurements = failed ? [] : data;
      const values = measurements.map(m => m.value).filter(v => typeof v === 'number');
      const avgCPM = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;

      return {
        site: site.label,
        key,
        // ok        — at least one numeric reading
        // no-data   — the request worked, the area simply has no recent readings
        // unavailable — the request itself failed
        status: failed ? 'unavailable' : values.length > 0 ? 'ok' : 'no-data',
        error: failed ? (data?.error || (data?.rawText ? 'unexpected response body' : 'unknown error')) : null,
        recentReadings: values.length,
        avgCPM,
        maxCPM: values.length > 0 ? Math.max(...values) : null,
        // Normal background: 10-80 CPM. >100 CPM warrants attention.
        anomaly: avgCPM !== null && avgCPM > 100,
        lastReading: measurements[0]?.captured_at || null,
      };
    })
  );

  const withData = results.filter(r => r.status === 'ok');
  const noData = results.filter(r => r.status === 'no-data');
  const unavailable = results.filter(r => r.status === 'unavailable');
  const anomalies = results.filter(r => r.anomaly);

  // Nothing came back at all: this is a failed source, not all-clear. Throwing lets
  // runSource report `status: error`, so the dashboard's "28/29 sources" stops
  // counting an outage as a success and the panel can say why it is empty.
  if (withData.length === 0) {
    const reason = unavailable[0]?.error || 'no recent readings';
    throw new Error(`Safecast returned no usable readings for any of ${results.length} sites (${reason})`);
  }

  const coverage = {
    total: results.length,
    withData: withData.length,
    noData: noData.length,
    unavailable: unavailable.length,
    complete: withData.length === results.length,
  };

  let signals;
  if (anomalies.length > 0) {
    signals = anomalies.map(a => `ELEVATED RADIATION at ${a.site}: ${a.avgCPM?.toFixed(1)} CPM (normal: 10-80)`);
    // Say out loud that the all-clear covers only the sites that answered.
    if (!coverage.complete) {
      signals.push(`Radiation check covered ${withData.length} of ${results.length} sites — the rest returned no data`);
    }
  } else if (coverage.complete) {
    signals = ['All monitored nuclear sites within normal radiation levels'];
  } else {
    signals = [
      `Only ${withData.length} of ${results.length} nuclear sites returned readings ` +
      `(${unavailable.length} unavailable, ${noData.length} without recent data) — ` +
      'normal levels cannot be confirmed for the rest',
    ];
  }

  return {
    source: 'Safecast',
    timestamp: new Date().toISOString(),
    sites: results,
    coverage,
    signals,
  };
}

if (process.argv[1]?.endsWith('safecast.mjs')) {
  const data = await briefing();
  console.log(JSON.stringify(data, null, 2));
}
