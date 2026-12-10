// Translation service — orchestration only.
//
// Contract with the sweep: it is *called after* the original data has been broadcast,
// it never throws into the sweep loop, and it stops as soon as a newer round has
// replaced the data it was working on. Everything it writes lands on the item objects
// that the browser already has (headlineZh / textZh / titleZh), never on `meta`
// (memory._compactForStorage keeps a reference to meta and would archive it).

import { visibleItems } from '../../dashboard/visible.mjs';
import { cacheKey } from './cache.mjs';
import { isMostlyCjk } from './prompt.mjs';
import { normalizeServiceOptions } from './options.mjs';

// Defaults and legal ranges live in options.mjs (`positiveInt`), so the constructor
// has a single source of truth for maxItems and friends.

// Longest prefix of an item that is worth translating. The cards show ~96 Chinese
// characters, which comes from roughly 200 English characters; translating a 2 800
// character Telegram post in full triples the round time for text nobody scrolls to.
// The "译" toggle still reveals the untouched original, so nothing is lost from view.
const MAX_INPUT_CHARS = 400;

function capText(text) {
  const s = String(text || '');
  if (s.length <= MAX_INPUT_CHARS) return s;
  const cut = s.slice(0, MAX_INPUT_CHARS);
  const space = cut.lastIndexOf(' ');
  return (space > MAX_INPUT_CHARS * 0.6 ? cut.slice(0, space) : cut).trim();
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Mark every entry of `units` that never received a status.
 * Returns the broadcast payload so the caller can flip the cards to the "原" badge.
 */
function collectUntouched(units, summary) {
  const payload = [];
  for (const unit of units) {
    for (const entry of unit.entries) {
      if (entry.ref.translationStatus) continue;
      entry.ref.translationStatus = 'fallback';
      entry.ref.translationSkipped = true;
      summary.skipped += 1;
      payload.push({ id: entry.id, status: 'fallback' });
    }
  }
  return payload;
}

export class TranslationService {
  constructor({ config = {}, engine, cache, broadcast, log, language } = {}) {
    // Throws TranslationConfigError on a nonsensical knob instead of coercing it:
    // a batch size of -1 used to spin `chunk()` forever on the main thread.
    const limits = normalizeServiceOptions(config);
    this.config = config;
    this.engine = engine;
    this.cache = cache;
    this.broadcast = broadcast || (() => {});
    this.log = log || (() => {});
    this.language = language || 'en';
    this.batchSize = limits.batchSize;
    this.concurrency = limits.concurrency;
    this.maxItems = limits.maxItems;
    // Hard stop so a slow model cannot run past the next sweep window.
    this.budgetMs = limits.budgetMs;
    this.lastSummary = null;
  }

  get enabled() {
    return this.language === 'zh' && Boolean(this.engine?.enabled);
  }

  /**
   * @param {object} data synthesized payload (already assigned to currentData)
   * @param {{roundId:string, isCurrent?:() => boolean}} ctx
   */
  async run(data, ctx = {}) {
    const roundId = ctx.roundId || data?.meta?.timestamp || '';
    const isCurrent = ctx.isCurrent || (() => true);

    if (!this.enabled) {
      data.translation = {
        status: 'off',
        reason: this.language === 'zh' ? 'engine-not-configured' : 'locale-not-zh',
        updatedAt: new Date().toISOString(),
      };
      return data.translation;
    }

    const started = Date.now();
    const items = visibleItems(data, { maxItems: this.maxItems });
    const summary = {
      status: 'running',
      provider: this.engine.provider,
      model: this.engine.model,
      language: this.language,
      items: items.length,
      translated: 0,
      cached: 0,
      failed: 0,   // a request was made and came back unusable
      skipped: 0,  // never attempted (budget spent, engine gave up, round replaced)
      requests: 0,
      ms: 0,
      cache: null,
      updatedAt: new Date().toISOString(),
    };

    // Publish "running" up front so the header can show progress during the
    // 3-minute cold round instead of looking idle until the last batch lands.
    if (isCurrent()) data.translation = { ...summary };

    // 1. Cache first — a warm round paints Chinese immediately, without any model work.
    //    Identical text is also collapsed here: `seen` in visible.mjs only dedupes by
    //    position id (news:0, tgU:0), so the same sentence in two panels used to be
    //    sent to the model twice.
    const cachedItems = [];
    /** @type {Map<string, {key:string, text:string, entries:object[]}>} */
    const units = new Map();

    for (const item of items) {
      if (isMostlyCjk(item.text)) {
        item.ref.translationStatus = 'source';
        continue;
      }
      const text = capText(item.text);
      const key = cacheKey({ text, model: this.engine.model });
      const hit = this.cache?.get(key);
      if (hit) {
        item.ref[item.target] = hit;
        item.ref.translationStatus = 'ok';
        item.ref.translationCached = true;
        cachedItems.push({ id: item.id, zh: hit, status: 'ok', cached: true });
        summary.cached += 1;
        continue;
      }
      let unit = units.get(key);
      if (!unit) {
        unit = { key, text, entries: [] };
        units.set(key, unit);
      }
      unit.entries.push(item);
    }

    // Cache hits are published *before* the probe. Preflighting first meant an engine
    // that was briefly offline threw away translations we already had on disk.
    if (cachedItems.length && isCurrent()) {
      this.broadcast({ type: 'translations', roundId, items: cachedItems });
    }

    const pending = [...units.values()];

    // 2. Only ask the engine whether it is alive when there is something left to ask it.
    if (pending.length && typeof this.engine.preflight === 'function') {
      const probe = await this.engine.preflight();
      // Custom engines may still return a plain boolean.
      const ok = typeof probe === 'boolean' ? probe : probe?.ok !== false;
      if (!ok) {
        const detail = typeof probe === 'object' && probe ? probe : {};
        const payload = collectUntouched(pending, summary);
        summary.status = 'engine-unreachable';
        summary.reason = detail.reason || 'preflight failed';
        summary.ms = Date.now() - started;
        summary.cache = this.cache?.stats || null;
        summary.updatedAt = new Date().toISOString();
        if (payload.length && isCurrent()) {
          this.broadcast({ type: 'translations', roundId, items: payload });
        }
        // Publish the state even when there was nothing to broadcast: the cached
        // hits above are already in `data`, and the summary has to say so.
        if (isCurrent()) data.translation = { ...summary };
        this.lastSummary = summary;
        this.log(
          `[translate] engine unreachable at ${this.engine.baseUrl} (${summary.reason}) — ` +
          `${summary.cached} cached kept, ${summary.skipped} left in English`
        );
        return summary;
      }
    }

    // 3. Translate the rest in bounded batches. Concurrency is capped so a local
    //    model is not asked to run four generations at once on 8 GPU cores.
    const batches = chunk(pending, this.batchSize);
    let cursor = 0;
    // Set when the engine times out: further requests would hang the same way.
    let engineDown = false;

    const applyBatch = (batch, lines) => {
      const payload = [];
      batch.forEach((unit, i) => {
        const zh = lines[i];
        if (!zh) {
          for (const entry of unit.entries) {
            entry.ref.translationStatus = 'fallback';
            summary.failed += 1;
          }
          return;
        }
        this.cache?.set(unit.key, zh);
        // One translation, many cards.
        for (const entry of unit.entries) {
          entry.ref[entry.target] = zh;
          entry.ref.translationStatus = 'ok';
          entry.ref.translationCached = false;
          payload.push({ id: entry.id, zh, status: 'ok' });
          summary.translated += 1;
        }
      });
      if (payload.length && isCurrent()) {
        this.broadcast({ type: 'translations', roundId, items: payload });
        data.translation = { ...summary, ms: Date.now() - started, updatedAt: new Date().toISOString() };
      }
    };

    const markFailed = (batch) => {
      const payload = [];
      for (const unit of batch) {
        for (const entry of unit.entries) {
          entry.ref.translationStatus = 'fallback';
          summary.failed += 1;
          payload.push({ id: entry.id, status: 'fallback' });
        }
      }
      // The browser only learns about a failed item through this event; without it
      // the card sat there without the "原" badge until the next full repaint.
      if (payload.length && isCurrent()) {
        this.broadcast({ type: 'translations', roundId, items: payload });
      }
    };

    // A batch that comes back with the wrong number of lines is not retried as a
    // whole: one unparsable post would cost two full-length requests (~90 s each on
    // a 4B model). Bisecting isolates the offender and still saves the rest.
    const runBatch = async (batch, depth = 0) => {
      if (!isCurrent() || engineDown) return;
      if (Date.now() - started > this.budgetMs) {
        if (!engineDown) this.log(`[translate] round budget of ${this.budgetMs} ms exhausted — leaving the rest untranslated`);
        engineDown = true;
        return;
      }

      const result = await this.engine.translateBatch(batch.map((unit) => unit.text));
      summary.requests += 1;

      if (!isCurrent()) return;

      if (result.ok) {
        applyBatch(batch, result.lines);
        return;
      }

      if (result.reason === 'timeout') {
        engineDown = true;
        markFailed(batch);
        return;
      }

      if (batch.length > 1 && depth < 2) {
        const mid = Math.ceil(batch.length / 2);
        await runBatch(batch.slice(0, mid), depth + 1);
        await runBatch(batch.slice(mid), depth + 1);
        return;
      }

      markFailed(batch);
    };

    const worker = async () => {
      while (cursor < batches.length) {
        const batch = batches[cursor];
        cursor += 1;
        if (!isCurrent() || engineDown) return;
        await runBatch(batch);
      }
    };

    await Promise.all(Array.from({ length: Math.min(this.concurrency, batches.length) }, worker));

    // Whatever is still unmarked was never attempted: the budget ran out, the engine
    // died, or a newer round replaced this one. Count it as skipped so the round is
    // not reported as a clean "ok" while a third of the cards stayed English.
    const leftovers = collectUntouched(pending, summary);
    if (leftovers.length && isCurrent()) {
      this.broadcast({ type: 'translations', roundId, items: leftovers });
    }

    summary.ms = Date.now() - started;
    const done = summary.translated + summary.cached;
    if (summary.failed > 0 || summary.skipped > 0) {
      summary.status = done > 0 ? 'partial' : summary.failed > 0 ? 'failed' : 'skipped';
    } else {
      summary.status = 'ok';
    }
    summary.cache = this.cache?.stats || null;
    summary.updatedAt = new Date().toISOString();

    this.cache?.save();

    // Only publish the summary if this round is still the one on screen.
    if (isCurrent()) data.translation = { ...summary };

    this.lastSummary = summary;
    this.log(
      `[translate] ${summary.translated} translated, ${summary.cached} cached, ` +
      `${summary.failed} failed, ${summary.skipped} skipped, ${summary.requests} requests, ` +
      `${summary.ms} ms (${summary.status})`
    );
    return summary;
  }
}

export function createTranslationService(opts) {
  return new TranslationService(opts);
}
