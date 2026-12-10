// Persistent translation cache.
//
// Lives under runs/ (gitignored, wiped by `npm run clean`). Keys embed the prompt
// version, the quality-rule version and the model name, so editing the prompt,
// tightening the acceptance rules or switching models invalidates old entries instead
// of silently serving stale or wrongly-accepted wording.
//
// 2: keys carry QUALITY_VERSION. A cache written by zh-numbers-1 is dropped on load
//    rather than read with the new key (which would simply never match) — that keeps
//    runs/cache/translations.json from growing a dead tail that is saved back on every
//    round. The one-off cost is re-translating a single round after the upgrade.

import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname } from 'path';

import { PROMPT_VERSION, QUALITY_VERSION } from './prompt.mjs';

// Bumped with the key scheme: v2 keys carry QUALITY_VERSION, so a v1 file is dropped
// on load rather than migrated blind.
export const FORMAT_VERSION = 2;

export function cacheKey({
  text,
  model,
  promptVersion = PROMPT_VERSION,
  qualityVersion = QUALITY_VERSION,
}) {
  const normalised = String(text || '').replace(/\s+/g, ' ').trim();
  return createHash('sha1')
    .update(`${promptVersion}\u0000${qualityVersion}\u0000${model}\u0000${normalised}`)
    .digest('hex');
}

export class TranslationCache {
  constructor(filePath, options = {}) {
    this.filePath = filePath;
    this.maxEntries = Number(options.maxEntries || 3000);
    this.entries = new Map();
    this.hits = 0;
    this.misses = 0;
    this._dirty = false;
    this._load();
  }

  _load() {
    if (!this.filePath || !existsSync(this.filePath)) return;
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8'));
      // A file from an older rule set is discarded whole: its keys are unreachable
      // now, and keeping them would just re-save dead entries on every round.
      if (!raw || raw.version !== FORMAT_VERSION || typeof raw.entries !== 'object') return;
      for (const [key, value] of Object.entries(raw.entries)) {
        if (value && typeof value.zh === 'string' && value.zh.trim()) {
          this.entries.set(key, { zh: value.zh, at: Number(value.at) || 0 });
        }
      }
    } catch {
      // A corrupt cache must never break a sweep — start empty and overwrite later.
      this.entries.clear();
    }
  }

  get(key) {
    const hit = this.entries.get(key);
    if (!hit) {
      this.misses += 1;
      return null;
    }
    // Refresh recency so trimming drops the coldest entries first.
    this.entries.delete(key);
    this.entries.set(key, { zh: hit.zh, at: Date.now() });
    this.hits += 1;
    this._dirty = true;
    return hit.zh;
  }

  set(key, zh) {
    if (!zh || !String(zh).trim()) return;
    this.entries.delete(key);
    this.entries.set(key, { zh: String(zh), at: Date.now() });
    this._dirty = true;
    this._trim();
  }

  _trim() {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      this.entries.delete(oldest);
    }
  }

  save() {
    if (!this.filePath || !this._dirty) return false;
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      const payload = {
        version: FORMAT_VERSION,
        promptVersion: PROMPT_VERSION,
        qualityVersion: QUALITY_VERSION,
        entries: Object.fromEntries(this.entries),
      };
      const tmp = `${this.filePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(payload));
      renameSync(tmp, this.filePath);
      this._dirty = false;
      return true;
    } catch {
      return false;
    }
  }

  get size() { return this.entries.size; }

  get stats() {
    const total = this.hits + this.misses;
    return {
      size: this.entries.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: total === 0 ? 0 : Number((this.hits / total).toFixed(3)),
    };
  }
}
