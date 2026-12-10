// Validation for the delta thresholds that come from crucix.config.mjs.
//
// computeDelta() accepts arbitrary overrides, but the values travel through the
// config file, MemoryManager and a process restart. A typo there used to be silently
// ignored (the override was never passed at all). Reject bad values at construction
// so a configured threshold that does nothing cannot masquerade as a working one.
// F28: names are checked against the engine's own metric registry, imported from
// engine.mjs — never a second, hand-maintained list that can drift.

import { DELTA_METRIC_KEYS } from './engine.mjs';

export class DeltaConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeltaConfigError';
  }
}

const GROUPS = ['numeric', 'count'];
const KEY_RE = /^[a-z0-9_]+$/i;

/**
 * @param {object|null} raw - { numeric?: {[metric]: number}, count?: {...} }
 * @returns {{numeric?: object, count?: object}} a clean override object for computeDelta
 * @throws {DeltaConfigError} on an unknown metric or a non-finite / non-positive value
 */
export function normalizeThresholds(raw) {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new DeltaConfigError('delta.thresholds must be an object (or null for defaults)');
  }

  const unknown = Object.keys(raw).filter(k => !GROUPS.includes(k));
  if (unknown.length) {
    throw new DeltaConfigError(
      `delta.thresholds has unknown group(s): ${unknown.join(', ')} (expected ${GROUPS.join(', ')})`
    );
  }

  const out = {};
  for (const group of GROUPS) {
    const values = raw[group];
    if (values == null) continue;
    if (typeof values !== 'object' || Array.isArray(values)) {
      throw new DeltaConfigError(`delta.thresholds.${group} must be an object`);
    }
    const clean = {};
    for (const [key, value] of Object.entries(values)) {
      const path = `delta.thresholds.${group}.${key}`;
      if (!KEY_RE.test(key)) {
        throw new DeltaConfigError(`${path} is not a valid metric name`);
      }
      // F28: character shape is not enough. A key computeDelta() never reads
      // (wtii, WTI, or a count metric placed in the numeric group) is a no-op.
      const allowed = DELTA_METRIC_KEYS[group];
      if (!allowed.includes(key)) {
        const other = group === 'numeric' ? 'count' : 'numeric';
        const hint = DELTA_METRIC_KEYS[other].includes(key)
          ? ` (it belongs to the ${other} group)` : '';
        throw new DeltaConfigError(
          `${path} is not a known ${group} metric${hint}; expected one of: ${allowed.join(', ')}`
        );
      }
      // F29: 0 used to make `0 >= 0` true for an unchanged count, and severity
      // `0 >= 0 * 5` critical. 1 already means "flag any non-zero change".
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new DeltaConfigError(
          `${path} must be a finite number > 0 (got ${JSON.stringify(value)}). ` +
          'Use 1 to flag any non-zero change; 0 would also flag unchanged metrics.'
        );
      }
      clean[key] = value;
    }
    out[group] = clean;
  }
  return out;
}
