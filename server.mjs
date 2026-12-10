#!/usr/bin/env node
// Crucix Intelligence Engine — Dev Server
// Serves the Jarvis dashboard, runs sweep cycle, pushes live updates via SSE

import express from 'express';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import config from './crucix.config.mjs';
import { getLocale, getLanguage, currentLanguage, getSupportedLocales, t } from './lib/i18n.mjs';
import { fullBriefing, SOURCE_COUNT } from './apis/briefing.mjs';
import { synthesize, generateIdeas } from './dashboard/inject.mjs';
import { MemoryManager, DeltaConfigError } from './lib/delta/index.mjs';
import { createLLMProvider } from './lib/llm/index.mjs';
import { generateLLMIdeas } from './lib/llm/ideas.mjs';
import { TelegramAlerter } from './lib/alerts/telegram.mjs';
import { DiscordAlerter } from './lib/alerts/discord.mjs';
import { buildStatusMessage, buildBriefMessage } from './lib/alerts/commands.mjs';
import { createTranslationEngine } from './lib/translate/engine.mjs';
import { TranslationCache } from './lib/translate/cache.mjs';
import { createTranslationService } from './lib/translate/service.mjs';
import { assertTranslationConfig } from './lib/translate/options.mjs';
import { assertAihotDeployment } from './lib/aihot/config.mjs';
import { buildAihotDisplay, withDisplayView } from './lib/aihot/display.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const RUNS_DIR = join(ROOT, 'runs');
const MEMORY_DIR = join(RUNS_DIR, 'memory');

// Ensure directories exist
for (const dir of [RUNS_DIR, MEMORY_DIR, join(MEMORY_DIR, 'cold')]) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

// === State ===
let currentData = null;    // Current synthesized dashboard data
// Monotonic version of currentData. A round's meta.timestamp does not change when
// translations fill in Chinese text, so a timestamp alone cannot order two snapshots
// of the same round. Every snapshot, update, hello and translation event carries
// this number; the browser refuses any payload with a smaller one (see F21).
let dataRevision = 0;
let lastSweepTime = null;  // Timestamp of last sweep
let sweepStartedAt = null; // Timestamp when current/last sweep started
let sweepInProgress = false;
const startTime = Date.now();
const sseClients = new Set();

// === Delta/Memory ===
// config.delta.thresholds used to be dead configuration: MemoryManager always called
// computeDelta(..., {}, ...), so editing the file changed nothing. Inject here and
// refuse invalid values before the server starts listening.
let memory;
try {
  memory = new MemoryManager(RUNS_DIR, { thresholds: config.delta?.thresholds });
} catch (err) {
  if (!(err instanceof DeltaConfigError)) throw err;
  console.error('\n[Crucix] FATAL: invalid delta configuration.');
  console.error(`[Crucix] ${err.message}`);
  console.error('[Crucix] Fix crucix.config.mjs (or the DELTA_THRESHOLD_* variables), then restart.\n');
  process.exit(1);
}

// === Live content translation (news ticker + OSINT panel) ===
// Runs after the original payload is broadcast, so a slow or missing model can only
// delay the Chinese text — never the sweep, the alerts or the 15-minute refresh.
// A bad knob (a negative batch size, a timeout that is not a number) is refused here,
// before anything listens, instead of turning into a hung event loop later.
let translationEngine;
let translationService;
const translationCache = new TranslationCache(join(RUNS_DIR, 'cache', 'translations.json'));
try {
  assertTranslationConfig(config.translation);
  translationEngine = createTranslationEngine(config.translation, { log: console.log });
  translationService = createTranslationService({
    config: config.translation,
    engine: translationEngine,
    cache: translationCache,
    broadcast: (payload) => broadcast(payload),
    log: console.log,
    language: getLanguage(),
  });
} catch (err) {
  if (err?.name !== 'TranslationConfigError') throw err;
  console.error('\n[Crucix] FATAL: invalid translation configuration.');
  console.error(`[Crucix] ${err.message}`);
  console.error('[Crucix] Fix the value in .env (or unset it to use the default), then restart.\n');
  process.exit(1);
}

// === AIHOT deployment guard (A4, Plan §4.9) ===
// Runs before listen(): invalid boolean / non-loopback host / container enable are FATAL.
let aihotEnabled = false;
try {
  aihotEnabled = assertAihotDeployment(config).enabled;
} catch (err) {
  console.error('\n[Crucix] FATAL: invalid AIHOT deployment configuration.');
  console.error(`[Crucix] ${err.message}`);
  console.error('[Crucix] Fix AIHOT_* / HOST in .env, then restart.\n');
  process.exit(1);
}

function startTranslation(data) {
  if (!data) return;
  const roundId = data.meta?.timestamp || String(Date.now());
  translationService
    .run(data, { roundId, isCurrent: () => currentData === data })
    .catch((err) => console.error('[Crucix] Translation failed (non-fatal):', err.message));
}

// === Chat command data ===
// Both chat platforms render the same numbers through lib/alerts/commands.mjs,
// so the wording comes from the locale files instead of being duplicated here.
function statusContext() {
  return {
    uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
    lastSweepTime,
    nextSweepMs: lastSweepTime
      ? new Date(lastSweepTime).getTime() + config.refreshIntervalMinutes * 60000
      : null,
    sweepInProgress,
    sourcesOk: currentData?.meta?.sourcesOk || 0,
    sourcesTotal: currentData?.meta?.sourcesQueried || 0,
    sourcesFailed: currentData?.meta?.sourcesFailed || 0,
    llmEnabled: !!llmProvider?.isConfigured,
    llmName: llmProvider?.name || null,
    sseClients: sseClients.size,
    dashboardUrl: config.publicUrl || `http://localhost:${config.port}`,
  };
}

function briefContext() {
  const data = currentData || {};
  const tg = data.tg || {};
  const delta = memory.getLastDelta();
  return {
    direction: delta?.summary?.direction || null,
    totalChanges: delta?.summary?.totalChanges || 0,
    criticalChanges: delta?.summary?.criticalChanges || 0,
    vix: (data.fred || []).find(f => f.id === 'VIXCLS') || null,
    hy: (data.fred || []).find(f => f.id === 'BAMLH0A0HYM2') || null,
    energy: data.energy || {},
    metals: data.metals || {},
    osintUrgentCount: tg.urgent?.length || 0,
    osintTotalPosts: tg.posts || 0,
    urgentSamples: (tg.urgent || []).slice(0, 2).map(p => (p.text || '').substring(0, 80)),
    ideas: (data.ideas || []).slice(0, 3),
  };
}

// === LLM + Telegram + Discord ===
const llmProvider = createLLMProvider(config.llm);
const telegramAlerter = new TelegramAlerter(config.telegram);
const discordAlerter = new DiscordAlerter(config.discord || {});

if (llmProvider) console.log(`[Crucix] LLM enabled: ${llmProvider.name} (${llmProvider.model})`);
if (telegramAlerter.isConfigured) {
  console.log('[Crucix] Telegram alerts enabled');

  // ─── Two-Way Bot Commands ───────────────────────────────────────────────

  telegramAlerter.onCommand('/status', async () =>
    buildStatusMessage(statusContext(), { style: 'telegram' })
  );

  telegramAlerter.onCommand('/sweep', async () => {
    if (sweepInProgress) return t('bot.messages.sweepInProgress');
    // Fire and forget — don't block the bot response
    runSweepCycle().catch(err => console.error('[Crucix] Manual sweep failed:', err.message));
    return t('bot.messages.sweepTriggered');
  });

  telegramAlerter.onCommand('/brief', async () => {
    if (!currentData) return t('bot.messages.noDataYet');
    return buildBriefMessage(briefContext(), { style: 'telegram' });
  });

  telegramAlerter.onCommand('/portfolio', async () => t('bot.messages.portfolioNotAvailable'));

  // Start polling for bot commands
  telegramAlerter.startPolling(config.telegram.botPollingInterval);
}

// === Discord Bot ===
if (discordAlerter.isConfigured) {
  console.log('[Crucix] Discord bot enabled');

  // Reuse the same command handlers as Telegram (DRY) — text comes from the
  // locale files, only the bold markup differs.
  discordAlerter.onCommand('status', async () =>
    buildStatusMessage(statusContext(), { style: 'discord' })
  );

  discordAlerter.onCommand('sweep', async () => {
    if (sweepInProgress) return t('bot.messages.sweepInProgress');
    runSweepCycle().catch(err => console.error('[Crucix] Manual sweep failed:', err.message));
    return t('bot.messages.sweepTriggered');
  });

  discordAlerter.onCommand('brief', async () => {
    if (!currentData) return t('bot.messages.noDataYet');
    return buildBriefMessage(briefContext(), { style: 'discord' });
  });

  discordAlerter.onCommand('portfolio', async () => t('bot.messages.portfolioNotAvailable'));

  // Start the Discord bot (non-blocking — connection happens async)
  discordAlerter.start().catch(err => {
    console.error('[Crucix] Discord bot startup failed (non-fatal):', err.message);
  });
}

// === Express Server ===
const app = express();
app.use(express.static(join(ROOT, 'dashboard/public')));

// Serve loading page until first sweep completes, then the dashboard with injected locale
function injectLocale(html) {
  const locale = getLocale();
  const localeScript = `<script>window.__CRUCIX_LOCALE__ = ${JSON.stringify(locale).replace(/<\/script>/gi, '<\\/script>')};</script>`
    // The dashboard needs the language code itself: content fields (headlineZh …)
    // are chosen per language, which is not something a locale string can answer.
    + `<script>window.__CRUCIX_LANG__ = ${JSON.stringify(getLanguage())};</script>`
    // Loading page states the source count before any sweep has run, so the
    // real number has to come from the source registry rather than being hardcoded.
    + `<script>window.__CRUCIX_SOURCE_COUNT__ = ${SOURCE_COUNT};</script>`;
  return html.replace('</head>', `${localeScript}\n</head>`);
}

app.get('/', (req, res) => {
  if (!currentData) {
    const loadingPath = join(ROOT, 'dashboard/public/loading.html');
    res.type('html').send(injectLocale(readFileSync(loadingPath, 'utf-8')));
  } else {
    const htmlPath = join(ROOT, 'dashboard/public/jarvis.html');
    const html = readFileSync(htmlPath, 'utf-8');
    res.type('html').send(injectLocale(html));
  }
});

// API: current data
app.get('/api/data', (req, res) => {
  if (!currentData) return res.status(503).json({ error: t('api.errors.noDataYet') });
  // Stamp at response time, not from the stored object: a snapshot taken before a
  // translation batch must be distinguishable from the version that follows it.
  // D12=甲 读取路径：外层浅拷贝附加展示视图，绝不原地改 currentData.aihot（P1-1）。
  res.json({ ...withDisplayView(currentData, Date.now()), revision: dataRevision });
});

// API: health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.floor((Date.now() - startTime) / 1000),
    lastSweep: lastSweepTime,
    nextSweep: lastSweepTime
      ? new Date(new Date(lastSweepTime).getTime() + config.refreshIntervalMinutes * 60000).toISOString()
      : null,
    sweepInProgress,
    sweepStartedAt,
    sourcesOk: currentData?.meta?.sourcesOk || 0,
    sourcesFailed: currentData?.meta?.sourcesFailed || 0,
    llmEnabled: !!config.llm.provider,
    llmProvider: config.llm.provider,
    telegramEnabled: !!(config.telegram.botToken && config.telegram.chatId),
    refreshIntervalMinutes: config.refreshIntervalMinutes,
    language: currentLanguage,
  });
});

// API: available locales
app.get('/api/locales', (req, res) => {
  res.json({
    current: currentLanguage,
    supported: getSupportedLocales(),
  });
});

// SSE: live updates
app.get('/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  // The handshake carries the round that is on screen. EventSource reconnects on its
  // own after a network drop or a laptop waking up, and without this the browser kept
  // rendering the round it had before the drop until the next full sweep — including
  // every translation event it missed in between. The client compares this id with
  // what it is showing and pulls a fresh snapshot when they differ.
  res.write(`data: ${JSON.stringify(roundHello())}\n\n`);
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

function roundHello() {
  return {
    type: 'connected',
    roundId: currentData?.meta?.timestamp || null,
    revision: dataRevision,
    sweepInProgress,
    serverTime: new Date().toISOString(),
  };
}

function broadcast(data) {
  // Both a new sweep and a translation batch mutate currentData, so both raise its
  // revision. `update` carries the object itself (hence currentData.revision is
  // enough); `translations` is an event, so the number travels on the event too.
  if (data?.type === 'update' || data?.type === 'translations') {
    dataRevision += 1;
    if (currentData) currentData.revision = dataRevision;
    data.revision = dataRevision;
  }
  // D12=甲: on a full `update` event, attach the display view via a SHALLOW OUTER
  // COPY only. `data.data` IS currentData — never assign to data.data.aihot in place
  // (P1-1). `translations` is a delta event: no full view, no mutation of currentData.
  // `typeof` guard keeps the VM-extracted broadcast block (server-revision test)
  // runnable without importing the display module; the real server always has it.
  const canProject = typeof withDisplayView === 'function';
  const outbound = canProject && data?.type === 'update' && data.data
    ? { ...data, data: withDisplayView(data.data, Date.now()) }
    : data;
  const msg = `data: ${JSON.stringify(outbound)}\n\n`;
  for (const client of sseClients) {
    try { client.write(msg); } catch { sseClients.delete(client); }
  }
}

// === Sweep Cycle ===
async function runSweepCycle() {
  if (sweepInProgress) {
    console.log('[Crucix] Sweep already in progress, skipping');
    return;
  }

  sweepInProgress = true;
  sweepStartedAt = new Date().toISOString();
  broadcast({ type: 'sweep_start', timestamp: sweepStartedAt });
  console.log(`\n${'='.repeat(60)}`);
  console.log(`[Crucix] Starting sweep at ${new Date().toLocaleTimeString()}`);
  console.log(`${'='.repeat(60)}`);

  try {
    // 1. Run the full briefing sweep
    const rawData = await fullBriefing();

    // 2. Save to runs/latest.json
    writeFileSync(join(RUNS_DIR, 'latest.json'), JSON.stringify(rawData, null, 2));
    lastSweepTime = new Date().toISOString();

    // 3. Synthesize into dashboard format
    console.log('[Crucix] Synthesizing dashboard data...');
    const synthesized = await synthesize(rawData, { context: 'live' });

    // 4. Delta computation + memory
    // The ideas of the *previous* round have to be read before this round is
    // inserted: addRun() unshifts the new (still empty) record, so getLastRun()
    // afterwards returns this round and "avoid repeating these ideas" was handed an
    // empty list on every sweep.
    const previousIdeas = memory.getLastRun()?.ideas || [];
    const delta = memory.addRun(synthesized);
    synthesized.delta = delta;

    // 5. LLM-powered trade ideas (LLM-only feature) — isolated so failures don't kill sweep
    if (llmProvider?.isConfigured) {
      try {
        console.log('[Crucix] Generating LLM trade ideas...');
        const llmIdeas = await generateLLMIdeas(llmProvider, synthesized, delta, previousIdeas);
        if (llmIdeas) {
          synthesized.ideas = llmIdeas;
          synthesized.ideasSource = 'llm';
          // The run was archived before the ideas existed. Write them back, otherwise
          // the hot/cold history never records what the dashboard actually showed and
          // the next round's dedup context stays empty.
          memory.updateRunIdeas(synthesized.meta?.timestamp, llmIdeas);
          console.log(`[Crucix] LLM generated ${llmIdeas.length} ideas`);
        } else {
          synthesized.ideas = [];
          synthesized.ideasSource = 'llm-failed';
        }
      } catch (llmErr) {
        console.error('[Crucix] LLM ideas failed (non-fatal):', llmErr.message);
        synthesized.ideas = [];
        synthesized.ideasSource = 'llm-failed';
      }
    } else {
      synthesized.ideas = [];
      synthesized.ideasSource = 'disabled';
    }

    // 6. Alert evaluation — Telegram + Discord (LLM with rule-based fallback, multi-tier, semantic dedup)
    if (delta?.summary?.totalChanges > 0) {
      if (telegramAlerter.isConfigured) {
        telegramAlerter.evaluateAndAlert(llmProvider, delta, memory).catch(err => {
          console.error('[Crucix] Telegram alert error:', err.message);
        });
      }
      if (discordAlerter.isConfigured) {
        discordAlerter.evaluateAndAlert(llmProvider, delta, memory).catch(err => {
          console.error('[Crucix] Discord alert error:', err.message);
        });
      }
    }

    // 7. Post actionable ideas to Discord (HIGH confidence, short horizon, Kalshi-style)
    if (discordAlerter.isConfigured && synthesized.ideas?.length > 0) {
      discordAlerter.sendActionableIdeas(synthesized.ideas).catch(err => {
        console.error('[Crucix] Discord idea alert error:', err.message);
      });
    }

    // Prune old alerted signals
    memory.pruneAlertedSignals();

    currentData = synthesized;

    // 6. Push to all connected browsers
    broadcast({ type: 'update', data: currentData });

    // 7. Chinese translation of the two live panels — fire and forget.
    //    The sweep is already complete at this point; nothing below waits on it.
    startTranslation(currentData);

    console.log(`[Crucix] Sweep complete — ${currentData.meta.sourcesOk}/${currentData.meta.sourcesQueried} sources OK`);
    console.log(`[Crucix] ${currentData.ideas.length} ideas (${synthesized.ideasSource}) | ${currentData.news.length} news | ${currentData.newsFeed.length} feed items`);
    if (delta?.summary) console.log(`[Crucix] Delta: ${delta.summary.totalChanges} changes, ${delta.summary.criticalChanges} critical, direction: ${delta.summary.direction}`);
    console.log(`[Crucix] Next sweep at ${new Date(Date.now() + config.refreshIntervalMinutes * 60000).toLocaleTimeString()}`);

  } catch (err) {
    console.error('[Crucix] Sweep failed:', err.message);
    broadcast({ type: 'sweep_error', error: err.message });
  } finally {
    sweepInProgress = false;
  }
}

// === Startup ===
async function start() {
  const port = config.port;
  const host = config.host;

  // The source count is derived from the registry — it used to be a hardcoded
  // "26 Sources" while the sweep actually queried SOURCE_COUNT endpoints.
  const bannerSubtitle = `          Local Palantir · ${SOURCE_COUNT} Sources`.padEnd(46);

  console.log(`
  ╔══════════════════════════════════════════════╗
  ║           CRUCIX INTELLIGENCE ENGINE         ║
  ║${bannerSubtitle}║
  ╠══════════════════════════════════════════════╣
  ║  Dashboard:  http://localhost:${port}${' '.repeat(14 - String(port).length)}║
  ║  Bind:       ${host.padEnd(31)}║
  ║  Health:     http://localhost:${port}/api/health${' '.repeat(4 - String(port).length)}║
  ║  Refresh:    Every ${config.refreshIntervalMinutes} min${' '.repeat(20 - String(config.refreshIntervalMinutes).length)}║
  ║  LLM:        ${(config.llm.provider || 'disabled').padEnd(31)}║
  ║  Trans:      ${(translationService.enabled ? `${config.translation.provider} · ${config.translation.model}` : 'disabled').slice(0, 31).padEnd(31)}║
  ║  Telegram:   ${config.telegram.botToken ? 'enabled' : 'disabled'}${' '.repeat(config.telegram.botToken ? 24 : 23)}║
  ║  Discord:    ${config.discord?.botToken ? 'enabled' : config.discord?.webhookUrl ? 'webhook only' : 'disabled'}${' '.repeat(config.discord?.botToken ? 24 : config.discord?.webhookUrl ? 20 : 23)}║
  ╚══════════════════════════════════════════════╝
  `);

  const server = app.listen(port, host);

  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  if (!isLoopback) {
    console.warn(`[Crucix] WARNING: dashboard bound to ${host} — it has NO authentication.`);
    console.warn('[Crucix] Anyone who can reach this address can read all collected data.');
    console.warn('[Crucix] Unset HOST in .env to restore loopback-only binding.');
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[Crucix] FATAL: Port ${port} is already in use!`);
      console.error(`[Crucix] A previous Crucix instance may still be running.`);
      console.error(`[Crucix] Fix:  taskkill /F /IM node.exe   (Windows)`);
      console.error(`[Crucix]       kill $(lsof -ti:${port})   (macOS/Linux)`);
      console.error(`[Crucix] Or change PORT in .env\n`);
    } else {
      console.error(`[Crucix] Server error:`, err.stack || err.message);
    }
    process.exit(1);
  });

  server.on('listening', async () => {
    console.log(`[Crucix] Server running on http://localhost:${port} (bound to ${host})`);

    // Auto-open browser
    // NOTE: On Windows, `start` in PowerShell is an alias for Start-Service, not cmd's start.
    // We must use `cmd /c start ""` to ensure it works in both cmd.exe and PowerShell.
    const openCmd = process.platform === 'win32' ? 'cmd /c start ""' :
                    process.platform === 'darwin' ? 'open' : 'xdg-open';
    exec(`${openCmd} "http://localhost:${port}"`, (err) => {
      if (err) console.log('[Crucix] Could not auto-open browser:', err.message);
    });

    // Try to load existing data first for instant display (await so dashboard shows immediately)
    try {
      const existing = JSON.parse(readFileSync(join(RUNS_DIR, 'latest.json'), 'utf8'));
      const data = await synthesize(existing, { context: 'live' });
      currentData = data;
      console.log('[Crucix] Loaded existing data from runs/latest.json — dashboard ready instantly');
      broadcast({ type: 'update', data: currentData });
      // No translation here on purpose: the initial sweep starts immediately and
      // replaces this payload, so translating it would only occupy the model for
      // a round nobody sees. The sweep's own startTranslation() covers it.
    } catch {
      console.log('[Crucix] No existing data found — first sweep required');
    }

    // Run first sweep (refreshes data in background)
    console.log('[Crucix] Running initial sweep...');
    runSweepCycle().catch(err => {
      console.error('[Crucix] Initial sweep failed:', err.message || err);
    });

    // Schedule recurring sweeps
    setInterval(runSweepCycle, config.refreshIntervalMinutes * 60 * 1000);
  });
}

// Graceful error handling — log full stack traces for diagnosis
process.on('unhandledRejection', (err) => {
  console.error('[Crucix] Unhandled rejection:', err?.stack || err?.message || err);
});
process.on('uncaughtException', (err) => {
  console.error('[Crucix] Uncaught exception:', err?.stack || err?.message || err);
});

start().catch(err => {
  console.error('[Crucix] FATAL — Server failed to start:', err?.stack || err?.message || err);
  process.exit(1);
});
