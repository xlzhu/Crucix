// Range checks for the translation knobs.
//
// Every value here ends up in a loop bound or a timer, and `Number(x) || default`
// does not reject anything: `parseInt('-1')` is -1, so a negative batch size used to
// reach `chunk()` and turn its loop into an infinite synchronous spin that froze the
// whole event loop (the sweep, SSE and the dashboard all live on that thread).
//
// So: undefined/empty still falls back to the default (that keeps `.env` optional),
// but anything present must be a whole number inside a sane band, otherwise the value
// is refused loudly at startup instead of being silently coerced.

export class TranslationConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TranslationConfigError';
  }
}

const SPEC = {
  batchSize: { env: 'TRANSLATION_BATCH_SIZE', min: 1, max: 32, fallback: 8 },
  concurrency: { env: 'TRANSLATION_CONCURRENCY', min: 1, max: 8, fallback: 1 },
  maxItems: { env: 'TRANSLATION_MAX_ITEMS', min: 1, max: 400, fallback: 40 },
  budgetMs: { env: 'TRANSLATION_BUDGET_MS', min: 100, max: 3600000, fallback: 480000 },
  timeoutMs: { env: 'TRANSLATION_TIMEOUT_MS', min: 1000, max: 600000, fallback: 90000 },
  maxTokens: { env: 'TRANSLATION_MAX_TOKENS', min: 64, max: 8192, fallback: 1200 },
};

/**
 * @param {keyof typeof SPEC} name
 * @param {unknown} raw value straight from config/env
 * @param {number} [fallbackOverride] used when the caller has its own default
 */
export function positiveInt(name, raw, fallbackOverride) {
  const spec = SPEC[name];
  if (!spec) throw new Error(`unknown translation option: ${name}`);

  if (raw === undefined || raw === null || raw === '') {
    return fallbackOverride === undefined ? spec.fallback : fallbackOverride;
  }

  // Numbers and strings both arrive here: crucix.config.mjs deliberately keeps the
  // raw environment string so a bad value cannot be coerced into a legal default
  // before validation (F27). "8 " and "8" are the same value; "8garbage" is not.
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new TranslationConfigError(
      `${spec.env} must be a whole number (got ${JSON.stringify(raw)}).`,
    );
  }
  if (n < spec.min || n > spec.max) {
    throw new TranslationConfigError(
      `${spec.env} must be between ${spec.min} and ${spec.max} (got ${n}).`,
    );
  }
  return n;
}

export function normalizeServiceOptions(config = {}) {
  return {
    batchSize: positiveInt('batchSize', config.batchSize),
    concurrency: positiveInt('concurrency', config.concurrency),
    maxItems: positiveInt('maxItems', config.maxItems),
    budgetMs: positiveInt('budgetMs', config.budgetMs),
  };
}

export function normalizeEngineOptions(config = {}) {
  return {
    // The engine keeps its own 90 s default: it is also constructed directly by
    // tests and by callers that never load crucix.config.mjs.
    timeoutMs: positiveInt('timeoutMs', config.timeoutMs, 90000),
    maxTokens: positiveInt('maxTokens', config.maxTokens, 1200),
  };
}

/** Throws on the first bad knob — used by the server before it builds anything. */
export function assertTranslationConfig(config = {}) {
  normalizeServiceOptions(config);
  normalizeEngineOptions(config);
  return true;
}
