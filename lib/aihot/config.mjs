// AIHOT config parsing & deployment guard (Tasks A4, Plan §4.9).
// Strict: invalid values are FATAL, never silently coerced (F27 lesson).
// The raw env strings live in crucix.config.mjs; this module owns validation.

import { existsSync } from 'fs';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost', '[::1]']);

/** Parse AIHOT_ENABLED strictly: only 'true'/'false' (trimmed, case-insensitive). */
export function parseAihotEnabled(raw) {
  if (raw == null || raw === '') return false; // default off
  const v = String(raw).trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new Error(`AIHOT_ENABLED must be 'true' or 'false', got '${raw}'`);
}

function positiveInt(raw, label, fallback, max = Infinity) {
  if (raw == null || raw === '') return fallback;
  const v = String(raw).trim();
  if (!/^\d+$/.test(v)) throw new Error(`${label} must be a positive integer, got '${raw}'`);
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be > 0, got '${raw}'`);
  if (n > max) throw new Error(`${label} must be <= ${max}, got '${raw}'`);
  return n;
}

/** Normalize the aihot config group from crucix.config.mjs raw strings. */
export function normalizeAihotConfig(group = {}) {
  return {
    enabled: typeof group.enabled === 'boolean' ? group.enabled : parseAihotEnabled(group.enabled),
    limit: positiveInt(group.limit, 'AIHOT_LIMIT', 10, 100),
    window: group.window || '24h',
    requestTimeoutMs: positiveInt(group.requestTimeoutMs, 'AIHOT_REQUEST_TIMEOUT_MS', 3000),
    totalBudgetMs: positiveInt(group.totalBudgetMs, 'AIHOT_TOTAL_BUDGET_MS', 4000),
    retryMinRemainingMs: positiveInt(group.retryMinRemainingMs, 'AIHOT_RETRY_MIN_REMAINING_MS', 1500),
    maxStaleMs: positiveInt(group.maxStaleMs, 'AIHOT_MAX_STALE_MS', 180 * 60_000),
    actor: group.actor || null,
  };
}

/**
 * assertAihotDeployment({ aihot, host }) -> void | throws Error(FATAL)
 * Called in server.mjs before listen(). Rules (Plan §4.9):
 *  1. invalid boolean already rejected by parseAihotEnabled/normalize.
 *  2. enabled && host not loopback -> FATAL.
 *  3. enabled && /.dockerenv exists -> FATAL (no container enable in phase 1).
 */
export function assertAihotDeployment(config, deps = {}) {
  const exists = deps.existsSyncFn || existsSync;
  const aihot = config?.aihot || {};
  const enabled = typeof aihot.enabled === 'boolean' ? aihot.enabled : parseAihotEnabled(aihot.enabled);
  if (!enabled) return { enabled: false };
  const host = String(config?.host || '127.0.0.1').trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error('AIHOT 一期仅支持本机原生部署：AIHOT_ENABLED=true 时 HOST 必须为回环地址（127.0.0.1 / ::1 / localhost）');
  }
  if (exists('/.dockerenv')) {
    throw new Error('AIHOT 一期不支持容器内启用：检测到 /.dockerenv，且镜像固定 HOST=0.0.0.0 与仅本机约束冲突');
  }
  // Validate numeric knobs at startup too, so bad values fail before listening.
  normalizeAihotConfig(aihot);
  return { enabled: true };
}
