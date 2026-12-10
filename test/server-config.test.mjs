// Server configuration guard — default bind address and API error contract
//
// The dashboard has no authentication, so the default bind address must stay on
// loopback. These tests fail loudly if a future change re-opens the LAN by default.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const freshConfig = async (env) => {
  const saved = process.env.HOST;
  try {
    if (env === undefined) delete process.env.HOST;
    else process.env.HOST = env;
    const mod = await import(`../crucix.config.mjs?t=${Date.now()}${Math.random()}`);
    return mod.default;
  } finally {
    if (saved === undefined) delete process.env.HOST;
    else process.env.HOST = saved;
  }
};

describe('default bind address', () => {
  it('binds to loopback when HOST is not configured', async () => {
    const config = await freshConfig(undefined);
    assert.equal(config.host, '127.0.0.1');
  });

  it('honours an explicit HOST override', async () => {
    const config = await freshConfig('0.0.0.0');
    assert.equal(config.host, '0.0.0.0');
  });

  it('declares the loopback fallback in config source, not only in .env', () => {
    const configSource = readFileSync(join(ROOT, 'crucix.config.mjs'), 'utf-8');
    // .env can mask the runtime default, so assert the source keeps the fallback.
    assert.match(configSource, /process\.env\.HOST\s*\|\|\s*'127\.0\.0\.1'/);
  });

  it('keeps the documented default port', async () => {
    const config = await freshConfig(undefined);
    assert.equal(config.port, 3117);
  });

  it('passes both port and host to app.listen', () => {
    const server = readFileSync(join(ROOT, 'server.mjs'), 'utf-8');
    assert.match(server, /app\.listen\(port,\s*host\)/);
    // A bare app.listen(port) binds every interface — guard against regression.
    assert.doesNotMatch(server, /app\.listen\(port\)/);
  });

  it('warns when the dashboard is exposed beyond loopback', () => {
    const server = readFileSync(join(ROOT, 'server.mjs'), 'utf-8');
    assert.match(server, /NO authentication/);
  });
});

describe('api error localisation wiring', () => {
  it('routes the not-ready error through t()', () => {
    const server = readFileSync(join(ROOT, 'server.mjs'), 'utf-8');
    assert.match(server, /api\.errors\.noDataYet/);
    assert.doesNotMatch(server, /error: 'No data yet — first sweep in progress'/);
  });

  it('injects the locale payload into the loading page too', () => {
    const server = readFileSync(join(ROOT, 'server.mjs'), 'utf-8');
    const home = server.slice(server.indexOf("app.get('/',"), server.indexOf("app.get('/api/data'"));
    assert.match(home, /injectLocale\(readFileSync\(loadingPath/);
    assert.match(home, /injectLocale\(html\)/);
  });
});
