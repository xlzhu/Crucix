// Regression guards for the gaps that live in files rather than in logic:
// the index strip placeholder (F06), `npm run clean` targets (F07), the container
// bind address (F02) and the engine launcher's hardcoded personal paths (F09).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const html = read('dashboard/public/jarvis.html');
const en = JSON.parse(read('locales/en.json'));
const zh = JSON.parse(read('locales/zh.json'));

describe('markets strip placeholder', () => {
  it('keeps the slot when a quote is missing instead of rendering nothing', () => {
    assert.match(html, /if\(!q\|\|q\.error\|\|q\.price==null\)\{/);
    assert.match(html, /class="mc is-empty"/);
    assert.match(html, /metrics\.unavailable','暂不可用'/);
    // The old early return dropped the card entirely.
    assert.doesNotMatch(html, /if\(!q\|\|q\.error\|\|q\.price==null\) return '';/);
  });

  it('defines the placeholder strings in both locales', () => {
    for (const key of ['unavailable', 'noQuote']) {
      assert.equal(typeof en.metrics[key], 'string', `en.metrics.${key} missing`);
      assert.equal(typeof zh.metrics[key], 'string', `zh.metrics.${key} missing`);
      assert.notEqual(en.metrics[key], zh.metrics[key], `metrics.${key} is untranslated`);
    }
  });
});

describe('clean script', () => {
  it('removes the persistent translation cache too', () => {
    const clean = read('scripts/clean.mjs');
    assert.match(clean, /'runs\/latest\.json'/);
    assert.match(clean, /'runs\/memory'/);
    assert.match(clean, /'runs\/cache'/, 'translation cache lives in runs/cache');
  });

  it('warns that a running server rewrites what was deleted', () => {
    assert.match(read('scripts/clean.mjs'), /[Ss]top the server first/);
  });
});

describe('container bind address', () => {
  it('binds all interfaces inside the image, where loopback is unreachable', () => {
    assert.match(read('Dockerfile'), /^ENV HOST=0\.0\.0\.0/m);
  });

  it('does the same in compose so the published port has something to reach', () => {
    const compose = read('docker-compose.yml');
    assert.match(compose, /HOST: 0\.0\.0\.0/);
    assert.match(compose, /ports:/);
  });

  // F16: binding every interface *inside* the container is necessary, but publishing
  // the port on every host interface is not. There is no authentication in front of
  // the dashboard, so the default publish address has to be loopback.
  it('publishes the port on host loopback by default', () => {
    const compose = read('docker-compose.yml');
    assert.match(
      compose,
      /"\$\{BIND_ADDR:-127\.0\.0\.1\}:\$\{PORT:-3117\}:\$\{PORT:-3117\}"/,
      'the default port mapping must pin the host side to 127.0.0.1',
    );
    // The bare form listens on 0.0.0.0 on the host.
    assert.doesNotMatch(compose, /^\s+-\s+"\$\{PORT:-3117\}:\$\{PORT:-3117\}"$/m);
  });

  it('keeps LAN exposure an explicit opt-in', () => {
    const compose = read('docker-compose.yml');
    assert.match(compose, /BIND_ADDR=0\.0\.0\.0/);
  });

  it('keeps the local (non-container) default on loopback', () => {
    assert.match(read('crucix.config.mjs'), /host: process\.env\.HOST \|\| '127\.0\.0\.1'/);
  });
});

describe('engine launcher', () => {
  const script = read('scripts/start-engine.sh');

  it('has no personal absolute paths baked in', () => {
    assert.doesNotMatch(script, /\/Users\/mac\//);
    assert.doesNotMatch(script, /OPT_HOMEBREW_PLACEHOLDER/);
  });

  it('finds llama-server on PATH before falling back to prefixes', () => {
    assert.match(script, /command -v llama-server/);
    assert.match(script, /LLAMA_SERVER/);
    assert.match(script, /TRANSLATION_GGUF/);
  });

  it('fails with an actionable message when the model is missing', () => {
    assert.match(script, /no model file found/);
    assert.match(script, /TRANSLATION_GGUF=\/path\/to\/model\.gguf/);
  });
});
