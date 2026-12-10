// Crucix Configuration — all settings with env var overrides

import "./apis/utils/env.mjs"; // Load .env first

// Optional JSON overrides for containers, where editing the config file inside an
// image is inconvenient. Hand-edited values below take precedence (they are spread
// after this object). Values are validated by lib/delta/thresholds.mjs on startup.
function thresholdOverride(raw, label) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch { /* reported below */ }
  console.warn(`[config] ${label} is not a JSON object — ignored`);
  return {};
}

// F27: keep the raw environment string for every numeric knob. `parseInt(x) || d`
// silently turned `0`, `1.5`, `garbage` and `8garbage` into a legal default before
// assertTranslationConfig() ever saw them. options.mjs now owns parsing, range
// checks and the distinction between "unset" and "set but invalid"; only a genuinely
// absent value gets the documented default here.
function translationEnv(name, fallback) {
  const raw = process.env[name];
  return raw === undefined || raw === '' ? fallback : raw;
}

export default {
  port: parseInt(process.env.PORT) || 3117,
  // Bind address. Defaults to loopback so the unauthenticated dashboard is never
  // exposed to the LAN by accident. Set HOST=0.0.0.0 explicitly to opt in.
  host: process.env.HOST || '127.0.0.1',
  publicUrl: process.env.PUBLIC_URL || null,
  refreshIntervalMinutes: parseInt(process.env.REFRESH_INTERVAL_MINUTES) || 15,

  llm: {
    provider: process.env.LLM_PROVIDER || null, // anthropic | openai | gemini | codex | openrouter | minimax | mistral | ollama | grok
    apiKey: process.env.LLM_API_KEY || null,
    model: process.env.LLM_MODEL || null,
    baseUrl: process.env.OLLAMA_BASE_URL || null,
  },

  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || null,
    chatId: process.env.TELEGRAM_CHAT_ID || null,
    botPollingInterval: parseInt(process.env.TELEGRAM_POLL_INTERVAL) || 5000,
    channels: process.env.TELEGRAM_CHANNELS || null, // Comma-separated extra channel IDs
  },

  discord: {
    botToken: process.env.DISCORD_BOT_TOKEN || null,
    channelId: process.env.DISCORD_CHANNEL_ID || null,
    guildId: process.env.DISCORD_GUILD_ID || null, // Server ID (for instant slash command registration)
    webhookUrl: process.env.DISCORD_WEBHOOK_URL || null, // Fallback: webhook-only alerts (no bot needed)
  },

  // Live-content translation (news ticker + OSINT panel).
  // Independent from `llm` on purpose: translating headlines must not require the
  // trade-idea model, and vice versa. Default is off — nothing runs unless asked.
  translation: {
    provider: process.env.TRANSLATION_PROVIDER || 'off', // off | openai-compatible
    // :8082 is the llama.cpp `llama-server` we ship instructions for, running the
    // Tencent Hy-MT2-7B GGUF — it beat every general model we measured on proper
    // nouns (see docs/T6-model-benchmark-zh.md). mlx_lm.server uses :8081.
    baseUrl: process.env.TRANSLATION_BASE_URL || 'http://127.0.0.1:8082',
    model: process.env.TRANSLATION_MODEL || '',
    apiKey: process.env.TRANSLATION_API_KEY || '',
    // Raw strings, not parseInt + `|| default`: validation happens in
    // lib/translate/options.mjs, which also supplies the value used by the service
    // and the engine. Keep the documented defaults for genuinely absent values.
    timeoutMs: translationEnv('TRANSLATION_TIMEOUT_MS', '120000'),
    batchSize: translationEnv('TRANSLATION_BATCH_SIZE', '8'),
    // Local servers (llama-server, mlx_lm.server, Ollama) run one generation at a
    // time: a second request just queues and can time out. Raise only for a hosted API.
    concurrency: translationEnv('TRANSLATION_CONCURRENCY', '1'),
    maxItems: translationEnv('TRANSLATION_MAX_ITEMS', '40'),
    budgetMs: translationEnv('TRANSLATION_BUDGET_MS', '480000'),
    maxTokens: translationEnv('TRANSLATION_MAX_TOKENS', '1200'),
  },

  // AIHOT 中文 AI 资讯（第四阶段，默认关闭）。
  // 沿用 F27 模式：保留原始字符串，仅对真正未设置的值给默认；非法值由
  // lib/aihot/config.mjs 的 assertAihotDeployment() 在监听前 FATAL，不用 parseInt||default。
  aihot: {
    enabled: process.env.AIHOT_ENABLED ?? 'false',
    limit: process.env.AIHOT_LIMIT ?? '10',
    window: process.env.AIHOT_WINDOW || '24h',
    requestTimeoutMs: process.env.AIHOT_REQUEST_TIMEOUT_MS ?? '3000',
    totalBudgetMs: process.env.AIHOT_TOTAL_BUDGET_MS ?? '4000',
    retryMinRemainingMs: process.env.AIHOT_RETRY_MIN_REMAINING_MS ?? '1500',
    maxStaleMs: process.env.AIHOT_MAX_STALE_MS ?? String(180 * 60 * 1000),
    actor: process.env.AIHOT_ACTOR || null,
  },

  // Delta engine thresholds — override defaults from lib/delta/engine.mjs.
  // These are passed to MemoryManager by server.mjs and validated at startup.
  // Set thresholds to null (or leave both groups empty) for built-in defaults.
  // Containers can also use DELTA_THRESHOLD_NUMERIC / DELTA_THRESHOLD_COUNT as JSON.
  delta: {
    thresholds: {
      numeric: {
        ...thresholdOverride(process.env.DELTA_THRESHOLD_NUMERIC, 'DELTA_THRESHOLD_NUMERIC'),
        // Example overrides (uncomment to customize; these win over the env):
        // vix: 3,       // more sensitive to VIX moves
        // wti: 5,       // less sensitive to oil moves
      },
      count: {
        ...thresholdOverride(process.env.DELTA_THRESHOLD_COUNT, 'DELTA_THRESHOLD_COUNT'),
        // urgent_posts: 3,     // need ±3 urgent posts to flag
        // thermal_total: 1000, // need ±1000 thermal detections
      },
    },
  },
};
