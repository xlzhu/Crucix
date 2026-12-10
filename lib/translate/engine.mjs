// OpenAI-compatible translation adapter.
//
// Works with mlx_lm.server (:8081), Ollama (/v1), LM Studio (:1234) and any hosted
// OpenAI-compatible endpoint, so the translation engine is a config choice rather
// than a code change. Deliberately independent from LLM_PROVIDER: translating the
// news feed must not require the trade-idea model to be configured (and vice versa).

import {
  buildSystemPrompt,
  buildUserMessage,
  parseBatch,
  numbersPreserved,
  looksLikeTranslation,
  isMostlyCjk,
} from './prompt.mjs';
import { normalizeEngineOptions } from './options.mjs';

// One normalisation for every URL this module builds. A hosted "OpenAI-compatible"
// endpoint is commonly configured as either `http://host:1234` or `http://host:1234/v1`,
// and both must produce the same two URLs. Appending `/v1` unconditionally produced
// `…/v1/v1/models` for the second form, which failed the preflight and made a perfectly
// working engine look unreachable.
export function apiRoot(baseUrl) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  return /\/v1$/.test(base) ? base : `${base}/v1`;
}

export function chatUrl(baseUrl) {
  return `${apiRoot(baseUrl)}/chat/completions`;
}

// An OpenAI-compatible shim may answer but not implement the model list. That is a
// missing capability, not an unreachable engine, so the preflight lets the real
// translation request decide.
const PREFLIGHT_UNSUPPORTED = new Set([404, 405, 501]);

export class TranslationEngine {
  constructor(config = {}, deps = {}) {
    const limits = normalizeEngineOptions(config);
    this.provider = config.provider || 'off';
    this.baseUrl = config.baseUrl || 'http://127.0.0.1:8081';
    this.model = config.model || '';
    this.apiKey = config.apiKey || '';
    this.timeoutMs = limits.timeoutMs;
    this.maxTokens = limits.maxTokens;
    // Called as this.fetchImpl(...), so it must not rely on the global receiver:
    // a bare reference to globalThis.fetch throws "Illegal invocation" on Node.
    this.fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
    this.log = deps.log || (() => {});
  }

  get enabled() {
    return this.provider !== 'off' && this.provider !== '' && Boolean(this.model);
  }

  /** Auth headers, shared by the probe and the real request so they cannot drift. */
  get _authHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    return headers;
  }

  /**
   * Cheap reachability probe. A local runtime that died (or deadlocked after an
   * aborted stream) never answers /v1/models either, so this avoids burning the
   * whole round on requests that can only time out.
   *
   * @returns {Promise<{ok:boolean, reachable:boolean, models?:boolean, status?:number, reason?:string}>}
   *   `ok` — worth attempting a translation. `reachable` — the socket answered at all,
   *   so a failure can be reported as "engine up, request rejected" rather than "down".
   */
  async preflight(timeoutMs = 5000) {
    const url = `${apiRoot(this.baseUrl)}/models`;
    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers: this._authHeaders,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res?.ok) return { ok: true, reachable: true, models: true, status: res.status ?? 200 };
      if (PREFLIGHT_UNSUPPORTED.has(res?.status)) {
        return {
          ok: true,
          reachable: true,
          models: false,
          status: res.status,
          reason: 'models endpoint not implemented',
        };
      }
      return {
        ok: false,
        reachable: true,
        models: false,
        status: res?.status,
        reason: res?.status ? `HTTP ${res.status}` : 'empty response',
      };
    } catch (err) {
      return {
        ok: false,
        reachable: false,
        reason: err?.name === 'TimeoutError' ? 'timeout' : (err?.message || 'unreachable'),
      };
    }
  }

  async _request(texts, temperature) {
    const body = {
      model: this.model,
      temperature,
      max_tokens: this.maxTokens,
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: buildUserMessage(texts) },
      ],
    };

    const headers = this._authHeaders;

    const started = Date.now();
    const res = await this.fetchImpl(chatUrl(this.baseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`translation API ${res.status}: ${detail.substring(0, 160)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? '';
    return {
      content,
      ms: Date.now() - started,
      usage: {
        inputTokens: data?.usage?.prompt_tokens || 0,
        outputTokens: data?.usage?.completion_tokens || 0,
      },
    };
  }

  /**
   * Translate a batch of texts (one request).
   * @returns {Promise<{ok:boolean, lines:string[], reason?:string, ms:number, usage:object}>}
   */
  async translateBatch(texts) {
    if (!texts.length) return { ok: true, lines: [], ms: 0, usage: {} };

    let lastReason = '';
    let totalMs = 0;
    const usage = { inputTokens: 0, outputTokens: 0 };

    for (const temperature of [0.2, 0]) {
      try {
        const { content, ms, usage: u } = await this._request(texts, temperature);
        totalMs += ms;
        usage.inputTokens += u.inputTokens;
        usage.outputTokens += u.outputTokens;

        const parsed = parseBatch(content, texts.length);
        if (!parsed.ok) {
          lastReason = parsed.reason || 'unparsable response';
          continue;
        }

        const mismatch = parsed.lines.findIndex((line, i) =>
          !looksLikeTranslation(texts[i], line) || (!isMostlyCjk(texts[i]) && !numbersPreserved(texts[i], line)));

        if (mismatch >= 0) {
          lastReason = `item ${mismatch + 1} failed quality guard`;
          continue;
        }

        return { ok: true, lines: parsed.lines, ms: totalMs, usage };
      } catch (err) {
        if (err?.name === 'TimeoutError' || /aborted/i.test(err?.message || '')) {
          // Aborting a generation can leave a single-threaded local server stuck,
          // and a retry would both hang again and poison every later request.
          this.log(`[translate] batch of ${texts.length} timed out after ${totalMs + 0} ms — giving up`);
          return { ok: false, lines: [], reason: 'timeout', ms: totalMs, usage };
        }
        lastReason = err?.message || String(err);
      }
    }

    this.log(`[translate] batch of ${texts.length} failed: ${lastReason}`);
    return { ok: false, lines: [], reason: lastReason, ms: totalMs, usage };
  }
}

export function createTranslationEngine(config, deps) {
  return new TranslationEngine(config, deps);
}
