// Docker health check follows PORT (fourth review, F25).
//
// The image hardcoded localhost:3117 in HEALTHCHECK while the app and compose both
// honour PORT. With PORT=3118 the app listens on 3118 but the probe keeps asking
// 3117, so a working container is reported unhealthy.
//
// The test starts a real HTTP /api/health endpoint on an ephemeral port and runs the
// actual scripts/healthcheck.sh against it, so it proves the variable is used rather
// than checking a string in the Dockerfile.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts/healthcheck.sh');
const DOCKERFILE = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
const COMPOSE = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8');

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/api/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"status":"ok"}');
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function probe(port) {
  return new Promise((resolve) => {
    const child = spawn('sh', [SCRIPT], {
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    const timer = setTimeout(() => child.kill(), 10000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

describe('F25 · health check uses the configured port', () => {
  it('succeeds against a non-default port', async () => {
    const { server, port } = await serve();
    try {
      assert.notEqual(port, 3117, 'the test must actually exercise a non-default port');
      const { code, output } = await probe(port);
      assert.equal(code, 0, `probe failed on port ${port}: ${output}`);
    } finally {
      server.close();
    }
  });

  it('fails when nothing is listening on that port', async () => {
    const { server, port } = await serve();
    server.close();
    await new Promise((r) => server.on('close', r));
    const { code } = await probe(port);
    assert.notEqual(code, 0, 'a dead service must not be reported healthy');
  });

  it('no longer hardcodes 3117 in the probe, and the image declares PORT', () => {
    assert.doesNotMatch(DOCKERFILE, /HEALTHCHECK[\s\S]*?localhost:3117/);
    assert.match(DOCKERFILE, /CMD sh \/app\/scripts\/healthcheck\.sh/);
    assert.match(DOCKERFILE, /ENV PORT=3117/);
    assert.match(readFileSync(SCRIPT, 'utf8'), /\$\{PORT:-3117\}/);
  });

  it('keeps the app, the probe and the published mapping on one PORT variable', () => {
    assert.match(COMPOSE, /\$\{PORT:-3117\}:\$\{PORT:-3117\}/);
    assert.match(COMPOSE, /HOST: 0\.0\.0\.0/, 'the container still binds all interfaces');
    assert.match(readFileSync(join(ROOT, 'crucix.config.mjs'), 'utf8'), /parseInt\(process\.env\.PORT\) \|\| 3117/);
  });
});
