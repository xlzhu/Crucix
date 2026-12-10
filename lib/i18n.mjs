// Internationalization (i18n) Module
// Loads locale files and provides translation functions

import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const LOCALES_DIR = join(__dirname, '..', 'locales');

// Supported languages
const SUPPORTED_LOCALES = ['en', 'fr', 'zh'];
const DEFAULT_LOCALE = 'en';

// Cache loaded locales
const localeCache = new Map();

// Deduplicate repeated warnings so a bad config does not flood the log on every t() call.
const warnOnce = new Map();

/**
 * Get the current language from environment
 *
 * Priority: CRUCIX_LANG > LANGUAGE > LANG > DEFAULT_LOCALE
 * CRUCIX_LANG takes priority to avoid conflict with the Linux system LANGUAGE variable.
 * An explicitly configured but unsupported CRUCIX_LANG falls back to DEFAULT_LOCALE
 * and emits a recognizable warning instead of failing silently.
 *
 * @returns {string} Language code (e.g., 'en', 'zh')
 */
export function getLanguage() {
  const configured = process.env.CRUCIX_LANG;
  const raw = configured || process.env.LANGUAGE || process.env.LANG || DEFAULT_LOCALE;
  const lang = String(raw).toLowerCase().slice(0, 2);

  if (SUPPORTED_LOCALES.includes(lang)) {
    return lang;
  }

  if (configured) {
    // Only warn for explicit project configuration — system locale mismatches are normal.
    const warned = warnOnce.get('unsupported-lang');
    if (warned !== configured) {
      warnOnce.set('unsupported-lang', configured);
      console.warn(
        `[i18n] Unsupported CRUCIX_LANG "${configured}" — falling back to "${DEFAULT_LOCALE}". ` +
        `Supported: ${SUPPORTED_LOCALES.join(', ')}`
      );
    }
  }

  return DEFAULT_LOCALE;
}



/**
 * Load a locale file
 * @param {string} lang - Language code
 * @returns {object} Locale data
 */
function loadLocale(lang) {
  if (localeCache.has(lang)) {
    return localeCache.get(lang);
  }

  const localePath = join(LOCALES_DIR, `${lang}.json`);
  
  if (!existsSync(localePath)) {
    console.warn(`[i18n] Locale file not found: ${localePath}, falling back to ${DEFAULT_LOCALE}`);
    return loadLocale(DEFAULT_LOCALE);
  }

  try {
    const data = JSON.parse(readFileSync(localePath, 'utf-8'));
    localeCache.set(lang, data);
    return data;
  } catch (err) {
    console.error(`[i18n] Failed to load locale ${lang}:`, err.message);
    if (lang !== DEFAULT_LOCALE) {
      return loadLocale(DEFAULT_LOCALE);
    }
    return {};
  }
}

/**
 * Get the current locale data
 * @returns {object} Current locale data
 */
export function getLocale() {
  return loadLocale(getLanguage());
}

/**
 * Resolve a dot-separated key path inside a locale object
 * @param {object} locale - Locale data
 * @param {string} keyPath - Dot-separated key path
 * @returns {string|undefined} Value if found and a string
 */
function resolve(locale, keyPath) {
  let value = locale;
  for (const key of keyPath.split('.')) {
    if (value && typeof value === 'object' && key in value) {
      value = value[key];
    } else {
      return undefined;
    }
  }
  return typeof value === 'string' ? value : undefined;
}

/**
 * Translate a key path (e.g., 'dashboard.title')
 *
 * Missing keys fall back to English before giving up, so a partially translated
 * locale never renders raw key names in the interface. Only a key missing from
 * both the active locale and English is reported as a missing translation.
 *
 * @param {string} keyPath - Dot-separated key path
 * @param {object} params - Optional parameters for interpolation
 * @returns {string} Translated string, English fallback, or the key path
 */
export function t(keyPath, params = {}) {
  const lang = getLanguage();
  let value = resolve(loadLocale(lang), keyPath);

  if (value === undefined && lang !== DEFAULT_LOCALE) {
    value = resolve(loadLocale(DEFAULT_LOCALE), keyPath);
    if (value !== undefined) {
      warnOnceKey(`fallback:${keyPath}`, `[i18n] Missing "${lang}" translation, using "${DEFAULT_LOCALE}": ${keyPath}`);
    }
  }

  if (value === undefined) {
    warnOnceKey(`missing:${keyPath}`, `[i18n] Missing translation: ${keyPath}`);
    return keyPath;
  }

  // Interpolate parameters: {param} -> value
  return value.replace(/\{(\w+)\}/g, (_, key) => {
    return params[key] !== undefined ? params[key] : `{${key}}`;
  });
}

/**
 * Emit a warning at most once per distinct key
 * @param {string} id - Warning identity
 * @param {string} message - Message to print
 */
function warnOnceKey(id, message) {
  if (warnOnce.has(id)) return;
  warnOnce.set(id, true);
  console.warn(message);
}

/**
 * Get LLM system prompt in current language
 * @returns {string} System prompt for LLM
 */
export function getLLMPrompt() {
  const locale = getLocale();
  // Use loadLocale('en') for fallback since getLocale() doesn't accept a language argument
  const fallbackLocale = loadLocale('en');
  return locale.llm?.systemPrompt || fallbackLocale.llm?.systemPrompt || '';
}

/**
 * Get all supported locales info
 * @returns {Array} Array of locale info objects
 */
export function getSupportedLocales() {
  return SUPPORTED_LOCALES.map(code => {
    const locale = loadLocale(code);
    return {
      code,
      name: locale.meta?.name || code,
      nativeName: locale.meta?.nativeName || code
    };
  });
}

/**
 * Check if a language is supported
 * @param {string} lang - Language code
 * @returns {boolean}
 */
export function isSupported(lang) {
  return SUPPORTED_LOCALES.includes(lang?.toLowerCase()?.slice(0, 2));
}

// Export current language on module load
export const currentLanguage = getLanguage();

console.log(`[i18n] Language: ${currentLanguage}`);
