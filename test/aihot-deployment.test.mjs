import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAihotEnabled, normalizeAihotConfig, assertAihotDeployment } from '../lib/aihot/config.mjs';

test('A4-D-01 AIHOT_ENABLED 严格布尔解析', () => {
  assert.equal(parseAihotEnabled('true'), true);
  assert.equal(parseAihotEnabled(' TRUE '), true);
  assert.equal(parseAihotEnabled('False'), false);
  assert.equal(parseAihotEnabled(null), false);
  assert.equal(parseAihotEnabled(''), false);
  for (const bad of ['maybe', '1', '0', 'yes', 'TRUEish']) {
    assert.throws(() => parseAihotEnabled(bad), /must be 'true' or 'false'/, `${bad} 应拒绝`);
  }
});

test('A4-D-02 数值配置非法值 FATAL（不用 parseInt||default）', () => {
  assert.equal(normalizeAihotConfig({ limit: '10' }).limit, 10);
  assert.equal(normalizeAihotConfig({}).limit, 10);
  for (const bad of ['0', '-1', '1.5', '101', 'garbage', '8garbage']) {
    assert.throws(() => normalizeAihotConfig({ limit: bad }), /LIMIT|limit/i, `${bad} 应拒绝`);
  }
});

test('A4-D-03 默认关闭时任意 HOST/容器都放行', () => {
  const cfg = { aihot: { enabled: 'false' }, host: '0.0.0.0' };
  assert.deepEqual(assertAihotDeployment(cfg, { existsSyncFn: () => true }), { enabled: false });
});

test('A4-D-04 启用 + 非回环 HOST -> FATAL', () => {
  const cfg = { aihot: { enabled: 'true' }, host: '0.0.0.0' };
  assert.throws(() => assertAihotDeployment(cfg, { existsSyncFn: () => false }), /回环|仅支持本机/);
  assert.throws(() => assertAihotDeployment({ ...cfg, host: '192.168.1.5' }, { existsSyncFn: () => false }), /回环/);
});

test('A4-D-05 启用 + 回环 HOST 放行（非容器）', () => {
  for (const host of ['127.0.0.1', 'localhost', '::1']) {
    const cfg = { aihot: { enabled: 'true' }, host };
    assert.deepEqual(assertAihotDeployment(cfg, { existsSyncFn: () => false }), { enabled: true });
  }
});

test('A4-D-06 启用 + 容器（/.dockerenv 存在）-> FATAL', () => {
  const cfg = { aihot: { enabled: 'true' }, host: '127.0.0.1' };
  assert.throws(() => assertAihotDeployment(cfg, { existsSyncFn: () => true }), /容器|dockerenv/);
});
