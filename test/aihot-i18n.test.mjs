import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ZH = JSON.parse(readFileSync(join(ROOT, 'locales/zh.json'), 'utf8'));
const EN = JSON.parse(readFileSync(join(ROOT, 'locales/en.json'), 'utf8'));

function flat(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out);
    else out[key] = v;
  }
  return out;
}
const FZH = flat(ZH), FEN = flat(EN);

test('A6-I-01 AIHOT 键集合中英完全一致', () => {
  const zk = new Set(Object.keys(FZH).filter(k => k.startsWith('aihot') || k.startsWith('panels.aihot')));
  const ek = new Set(Object.keys(FEN).filter(k => k.startsWith('aihot') || k.startsWith('panels.aihot')));
  assert.deepEqual([...zk].sort(), [...ek].sort());
  assert.ok(zk.size >= 35, `AIHOT 词条数 ${zk.size} 应覆盖面板/状态/分类`);
});

test('A6-I-02 占位符名称中英一致', () => {
  const ph = s => [...String(s).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]).sort();
  for (const k of Object.keys(FZH)) {
    if (!k.startsWith('aihot') && !k.startsWith('panels.aihot')) continue;
    assert.deepEqual(ph(FZH[k]), ph(FEN[k]), `placeholder mismatch at ${k}`);
  }
  assert.deepEqual(ph(ZH.aihot.staleHint), ['time']);
});

test('A6-I-03 状态文案无硬编码英文（中文界面）', () => {
  for (const [k, v] of Object.entries(ZH.aihot.status)) {
    assert.ok(!/^[A-Za-z]/.test(String(v)), `zh 状态 ${k} 不应以英文开头: ${v}`);
  }
  // 已知枚举状态都有中文词条
  for (const s of ['ok', 'unchanged', 'throttled', 'no-cache', 'rate-limited', 'upstream-error', 'timeout', 'invalid-response', 'stale', 'unavailable']) {
    assert.ok(ZH.aihot.status[s], `缺状态词条 ${s}`);
  }
});

test('A6-I-04 t() 缺词回退：按 fallback → keyPath', () => {
  const html = readFileSync(join(ROOT, 'dashboard/public/jarvis.html'), 'utf8');
  const m = html.match(/function t\(keyPath, fallback\) \{[\s\S]*?\n\}/);
  assert.ok(m, 't() 未找到');
  const ctx = { L: { aihot: { status: { ok: '正常' } } } };
  vm.createContext(ctx);
  vm.runInContext(m[0], ctx);
  assert.equal(ctx.t('aihot.status.ok', 'OK'), '正常');
  assert.equal(ctx.t('aihot.status.nonexistent', 'FALLBACK'), 'FALLBACK');
  assert.equal(ctx.t('aihot.status.nonexistent'), 'aihot.status.nonexistent');
});

test('A6-I-05 分类含 other 且中英齐全', () => {
  for (const d of [ZH, EN]) {
    for (const c of ['ai-models', 'ai-products', 'industry', 'paper', 'tip', 'opinion', 'other']) {
      assert.ok(d.aihot.category[c], `缺分类词条 ${c}`);
    }
  }
});
