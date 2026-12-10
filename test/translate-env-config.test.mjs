// Translation configuration entry point (fifth review, F27).
//
// assertTranslationConfig() was already strict, but crucix.config.mjs used
// `parseInt(process.env.X) || default` before the validator ever saw the value:
// 0 -> 8, 1.5 -> 1, garbage -> 8, 8garbage -> 8. The fix keeps the raw string all
// the way to options.mjs. These tests load the REAL config in a fresh process with
// REAL environment variables, rather than passing a bad value straight to the
// validator (which would miss the coercion entirely).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_URL = pathToFileURL(join(ROOT, 'crucix.config.mjs')).href;
const OPTIONS_URL = pathToFileURL(join(ROOT, 'lib/translate/options.mjs')).href;
const CONFIG_SOURCE = readFileSync(join(ROOT, 'crucix.config.mjs'), 'utf8');

const KNOBS = [
  ['TRANSLATION_TIMEOUT_MS', 'timeoutMs'],
  ['TRANSLATION_BATCH_SIZE', 'batchSize'],
  ['TRANSLATION_CONCURRENCY', 'concurrency'],
  ['TRANSLATION_MAX_ITEMS', 'maxItems'],
  ['TRANSLATION_BUDGET_MS', 'budgetMs'],
  ['TRANSLATION_MAX_TOKENS', 'maxTokens'],
];

function loadFromEnv(overrides = {}) {
  const env = { ...process.env };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  const code = `
    const { default: config } = await import('${CONFIG_URL}');
    const { assertTranslationConfig, normalizeServiceOptions, normalizeEngineOptions } = await import('${OPTIONS_URL}');
    const keys = ${JSON.stringify(KNOBS.map(([, k]) => k))};
    let accepted = true, error = '';
    try { assertTranslationConfig(config.translation); } catch (e) { accepted = false; error = e.message; }
    console.log(JSON.stringify({
      accepted, error,
      raw: Object.fromEntries(keys.map(k => [k, config.translation[k]])),
      service: accepted ? normalizeServiceOptions(config.translation) : null,
      engine: accepted ? normalizeEngineOptions(config.translation) : null,
    }));
  `;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    env, encoding: 'utf8',
  }).trim());
}

describe('F27 · raw environment values reach the validator', () => {
  for (const value of ['0', '1.5', 'garbage', '8garbage', '-1', '33']) {
    it(`rejects TRANSLATION_BATCH_SIZE=${JSON.stringify(value)} instead of coercing it`, () => {
      const result = loadFromEnv({ TRANSLATION_BATCH_SIZE: value });
      assert.equal(result.accepted, false, `illegal value was accepted: ${JSON.stringify(result)}`);
      assert.equal(result.raw.batchSize, value, 'config must not rewrite the raw value');
      assert.match(result.error, /TRANSLATION_BATCH_SIZE/);
    });
  }

  for (const [envKey] of KNOBS.filter(([key]) => key !== 'TRANSLATION_BATCH_SIZE')) {
    it(`rejects a non-numeric ${envKey}`, () => {
      const result = loadFromEnv({ [envKey]: 'garbage' });
      assert.equal(result.accepted, false);
      assert.match(result.error, new RegExp(envKey));
    });
  }

  it('accepts a legal value and normalises it for the service (config keeps the raw string)', () => {
    const result = loadFromEnv({
      TRANSLATION_BATCH_SIZE: '4',
      TRANSLATION_TIMEOUT_MS: '120000',
    });
    assert.equal(result.accepted, true);
    assert.equal(result.raw.batchSize, '4');
    assert.equal(result.service.batchSize, 4);
    assert.equal(result.engine.timeoutMs, 120000, 'documented config default is preserved');
  });

  it('uses the documented default when the variable is genuinely absent', () => {
    const result = loadFromEnv({ TRANSLATION_BATCH_SIZE: undefined });
    assert.equal(result.accepted, true);
    assert.equal(result.service.batchSize, 8);
  });

  it('does not coerce numeric translation knobs in the config source', () => {
    assert.doesNotMatch(CONFIG_SOURCE, /parseInt\(process\.env\.TRANSLATION_/);
    assert.match(CONFIG_SOURCE, /translationEnv\('TRANSLATION_BATCH_SIZE'/);
  });
});
