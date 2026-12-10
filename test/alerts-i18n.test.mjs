// Alert & brief localization — regression tests
//
// The plan scopes "built-in alerts and briefs" into the first localization
// release. Keys existing in the locale files is not the same thing as being
// wired up, so these tests exercise the rendered text for both chat platforms
// without needing bot credentials.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { buildStatusMessage, buildBriefMessage, directionLabel, tierLabel } from '../lib/alerts/commands.mjs';
import { TelegramAlerter } from '../lib/alerts/telegram.mjs';
import { DiscordAlerter } from '../lib/alerts/discord.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const load = (lang) => JSON.parse(readFileSync(join(ROOT, 'locales', `${lang}.json`), 'utf-8'));
const en = load('en');
const zh = load('zh');

const flatten = (obj, prefix = '', acc = {}) => {
  for (const key of Object.keys(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const value = obj[key];
    if (value && typeof value === 'object') flatten(value, path, acc);
    else acc[path] = value;
  }
  return acc;
};
const EN = flatten(en);

const hasCJK = (text) => /[\u4e00-\u9fff]/.test(text);

let savedEnv;
beforeEach(() => {
  savedEnv = { CRUCIX_LANG: process.env.CRUCIX_LANG };
});
afterEach(() => {
  if (savedEnv.CRUCIX_LANG === undefined) delete process.env.CRUCIX_LANG;
  else process.env.CRUCIX_LANG = savedEnv.CRUIX_LANG ?? savedEnv.CRUIX_LANG;
});

// ─── /status ───
const STATUS_CTX = {
  uptimeSeconds: 3720,
  lastSweepTime: '2026-11-01T12:00:00.000Z',
  nextSweepMs: Date.now() + 60000,
  sweepInProgress: false,
  sourcesOk: 28,
  sourcesTotal: 29,
  sourcesFailed: 1,
  llmEnabled: false,
  llmName: null,
  sseClients: 2,
  dashboardUrl: 'http://localhost:3117',
};

describe('bot /status text', () => {
  it('renders Chinese labels and values under CRUCIX_LANG=zh', () => {
    process.env.CRUCIX_LANG = 'zh';
    const text = buildStatusMessage(STATUS_CTX, { style: 'telegram' });
    assert.ok(hasCJK(text), 'status reply should contain Chinese');
    assert.match(text, /运行时长/);
    assert.match(text, /数据源/);
    assert.match(text, /28\/29 正常/);
    assert.match(text, /（1 个失败）/);
    assert.match(text, /抓取进行中/);
    assert.match(text, /未启用/);
    assert.match(text, /SSE 客户端/);
    // Bold markers differ per platform but the title follows the locale.
    assert.match(text, /\*🖥️ CRUCIX 状态\*/);
  });

  it('keeps the upstream English wording for style=en', () => {
    process.env.CRUCIX_LANG = 'en';
    const telegram = buildStatusMessage(STATUS_CTX, { style: 'telegram' });
    assert.ok(telegram.startsWith('*🖥️ CRUCIX STATUS*'), telegram.split('\n')[0]);
    assert.match(telegram, /^Uptime: 1h 2m$/m);
    assert.match(telegram, /^Last sweep: .* UTC$/m);
    assert.match(telegram, /^Sources: 28\/29 OK \(1 failed\)$/m);
    assert.match(telegram, /^LLM: ❌ Disabled$/m);

    const discord = buildStatusMessage(STATUS_CTX, { style: 'discord' });
    assert.ok(discord.startsWith('**🖥️ CRUCIX STATUS**'), discord.split('\n')[0]);
  });

  it('reports "never"/"pending" through the locale', () => {
    process.env.CRUCIX_LANG = 'zh';
    const text = buildStatusMessage({ ...STATUS_CTX, lastSweepTime: null, nextSweepMs: null });
    assert.match(text, /上次抓取: 从未/);
    assert.match(text, /下次抓取: 等待中/);
  });
});

// ─── /brief ───
const BRIEF_CTX = {
  now: new Date('2026-11-01T12:34:56.000Z'),
  direction: 'risk-off',
  totalChanges: 4,
  criticalChanges: 1,
  vix: { value: 21.4 },
  hy: { value: 3.12 },
  energy: { wti: 68.2, brent: 72.1, natgas: 2.9 },
  metals: { gold: 4021, silver: 48.2 },
  osintUrgentCount: 3,
  osintTotalPosts: 120,
  urgentSamples: ['sample one', 'sample two'],
  ideas: [{ type: 'long', title: 'Gold breakout' }],
};

describe('bot /brief text', () => {
  it('renders Chinese labels under CRUCIX_LANG=zh', () => {
    process.env.CRUCIX_LANG = 'zh';
    const text = buildBriefMessage(BRIEF_CTX, { style: 'telegram' });
    assert.match(text, /CRUCIX 简报/);
    assert.match(text, /方向: \*避险\*/);
    assert.match(text, /4 项变化, 1 严重/);
    assert.match(text, /3 条紧急信号, 120 条帖文/);
    assert.match(text, /重点思路/);
    // Ticker labels stay as-is by design (see T3 §2.4).
    assert.match(text, /VIX: 21\.4/);
  });

  it('keeps the upstream English structure for style=en', () => {
    process.env.CRUCIX_LANG = 'en';
    const text = buildBriefMessage(BRIEF_CTX, { style: 'telegram' });
    assert.match(text, /^\*📋 CRUCIX BRIEF\*$/m);
    assert.match(text, /Direction: \*RISK-OFF\* \| 4 changes, 1 critical/);
    assert.match(text, /📡 OSINT: 3 urgent signals, 120 total posts/);
    assert.match(text, /💡 \*Top Ideas:\*/);
    assert.match(text, /  • sample one/);
  });

  it('omits the delta section when there is no baseline', () => {
    process.env.CRUCIX_LANG = 'zh';
    const text = buildBriefMessage({ ...BRIEF_CTX, direction: null }, { style: 'telegram' });
    assert.doesNotMatch(text, /方向/);
  });
});

// ─── Tier / confidence labels ───
describe('alert label helpers', () => {
  it('translates tiers and keeps unknown ones readable', () => {
    process.env.CRUCIX_LANG = 'zh';
    assert.equal(tierLabel('FLASH'), '特急');
    assert.equal(tierLabel('PRIORITY'), '优先');
    assert.equal(tierLabel('ROUTINE'), '常规');
    assert.equal(tierLabel('WHATEVER'), 'WHATEVER');
  });

  it('translates delta directions', () => {
    process.env.CRUCIX_LANG = 'zh';
    assert.equal(directionLabel('risk-off'), '避险');
    assert.equal(directionLabel('risk-on'), '逐险');
    assert.equal(directionLabel('mixed'), '混合');
    process.env.CRUCIX_LANG = 'en';
    assert.equal(directionLabel('risk-off'), 'RISK-OFF');
  });
});

// ─── Telegram ───
const tgDelta = { summary: { direction: 'risk-off', totalChanges: 3, criticalChanges: 1 } };

describe('telegram module localization', () => {
  const capture = () => {
    const alerter = new TelegramAlerter({ botToken: 'token', chatId: '42' });
    const sent = [];
    alerter.sendMessage = async (text) => { sent.push(text); return { ok: true }; };
    return { alerter, sent };
  };

  it('localizes /help including every command description', async () => {
    process.env.CRUCIX_LANG = 'zh';
    const { alerter, sent } = capture();
    await alerter._handleMessage({ text: '/help', chat: { id: 42 }, message_id: 1 });
    assert.equal(sent.length, 1);
    assert.match(sent[0], /CRUCIX 机器人命令/);
    assert.match(sent[0], /查看当前系统健康状态/);
    assert.match(sent[0], /命令不区分大小写/);
  });

  it('localizes /mute, /unmute and /alerts', async () => {
    process.env.CRUCIX_LANG = 'zh';
    const { alerter, sent } = capture();

    await alerter._handleMessage({ text: '/mute 2', chat: { id: 42 }, message_id: 2 });
    assert.match(sent[0], /告警已静音 2 小时/);
    assert.match(sent[0], /使用 \/unmute 恢复/);

    await alerter._handleMessage({ text: '/unmute', chat: { id: 42 }, message_id: 3 });
    assert.match(sent[1], /告警已恢复/);

    await alerter._handleMessage({ text: '/alerts', chat: { id: 42 }, message_id: 4 });
    assert.match(sent[2], /近期没有告警/);

    alerter._recordAlert('FLASH');
    await alerter._handleMessage({ text: '/alerts', chat: { id: 42 }, message_id: 5 });
    assert.match(sent[3], /近期告警（最近 1 条）/);
    assert.match(sent[3], /特急/);
  });

  it('localizes the rule-based fallback evaluation', () => {
    process.env.CRUCIX_LANG = 'zh';
    const alerter = new TelegramAlerter({});
    const nuke = alerter._ruleBasedEvaluation([{ key: 'nuke_anomaly', severity: 'critical' }], tgDelta);
    assert.equal(nuke.tier, 'FLASH');
    assert.equal(nuke.headline, '检测到核异常');
    assert.match(nuke.reason, /Safecast 辐射监测器/);
    assert.match(nuke.actionable, /仪表盘/);
    assert.equal(nuke.crossCorrelation, '辐射监测');

    const quiet = alerter._ruleBasedEvaluation([], tgDelta);
    assert.equal(quiet.shouldAlert, false);
    assert.match(quiet.reason, /未达到告警阈值/);
  });

  it('formats tiered alerts with localized field names', () => {
    process.env.CRUCIX_LANG = 'zh';
    const alerter = new TelegramAlerter({});
    const text = alerter._formatTieredAlert({
      headline: '检测到核异常',
      reason: '原因',
      confidence: 'HIGH',
      actionable: '立即查看仪表盘',
      signals: ['nuke_anomaly'],
      crossCorrelation: '辐射监测',
    }, tgDelta, 'FLASH');

    assert.match(text, /\*CRUCIX 特急\*/);
    assert.match(text, /置信度: 🟢 高/);
    assert.match(text, /方向: 避险/);
    assert.match(text, /交叉印证: 辐射监测/);
    assert.match(text, /\*建议动作:\*/);
    assert.match(text, /\*信号:\*/);
  });

  it('keeps English output byte-compatible apart from the documented field label', () => {
    process.env.CRUCIX_LANG = 'en';
    const alerter = new TelegramAlerter({});
    const text = alerter._formatTieredAlert({
      headline: 'Nuclear Anomaly Detected',
      reason: 'reason',
      confidence: 'HIGH',
      actionable: 'Check dashboard',
      signals: ['nuke_anomaly'],
      crossCorrelation: 'radiation monitors',
    }, tgDelta, 'FLASH');

    assert.match(text, /\*CRUCIX FLASH\*/);
    assert.match(text, /Confidence: 🟢 HIGH/);
    assert.match(text, /Direction: RISK-OFF/);
    assert.match(text, /Cross-Correlation: radiation monitors/);
  });

  it('localizes /status and /brief handlers registered by server.mjs', () => {
    const server = readFileSync(join(ROOT, 'server.mjs'), 'utf-8');
    assert.match(server, /buildStatusMessage\(statusContext\(\), \{ style: 'telegram' \}\)/);
    assert.match(server, /buildStatusMessage\(statusContext\(\), \{ style: 'discord' \}\)/);
    assert.match(server, /buildBriefMessage\(briefContext\(\), \{ style: 'telegram' \}\)/);
    assert.match(server, /buildBriefMessage\(briefContext\(\), \{ style: 'discord' \}\)/);
    // No English status/brief text may survive outside the locale files.
    assert.doesNotMatch(server, /Uptime: \$\{/);
    assert.doesNotMatch(server, /Last sweep: \$\{/);
    assert.doesNotMatch(server, /Sources: \$\{/);
  });
});

// ─── Discord ───
function fakeInteraction(commandName, { number = null } = {}) {
  const replies = [];
  return {
    replies,
    interaction: {
      commandName,
      options: {
        getNumber: () => number,
        getString: () => '',
      },
      reply: async (payload) => { replies.push(payload); },
      deferReply: async () => {},
      editReply: async (payload) => { replies.push(payload); },
    },
  };
}

describe('discord module localization', () => {
  const makeAlerter = () => new DiscordAlerter({ webhookUrl: 'https://example.invalid/hook' });

  it('localizes the built-in slash command replies', async () => {
    process.env.CRUCIX_LANG = 'zh';
    const alerter = makeAlerter();

    const mute = fakeInteraction('mute', { number: 2 });
    await alerter._handleCommand(mute.interaction);
    assert.match(mute.replies[0].embeds[0].title, /告警已静音/);
    assert.match(mute.replies[0].embeds[0].description, /告警已静音 2 小时/);
    assert.match(mute.replies[0].embeds[0].description, /使用 \/unmute 恢复/);

    const unmute = fakeInteraction('unmute');
    await alerter._handleCommand(unmute.interaction);
    assert.match(unmute.replies[0].embeds[0].title, /告警已恢复/);

    const alerts = fakeInteraction('alerts');
    await alerter._handleCommand(alerts.interaction);
    assert.match(alerts.replies[0].content, /近期没有告警/);

    alerter._recordAlert('PRIORITY');
    const alerts2 = fakeInteraction('alerts');
    await alerter._handleCommand(alerts2.interaction);
    assert.match(alerts2.replies[0].embeds[0].title, /近期告警（1 条）/);
    assert.match(alerts2.replies[0].embeds[0].description, /优先/);

    const unknown = fakeInteraction('nope');
    await alerter._handleCommand(unknown.interaction);
    assert.match(unknown.replies[0].content, /未知命令：\/nope/);
  });

  it('builds localized alert embeds', () => {
    process.env.CRUCIX_LANG = 'zh';
    const alerter = makeAlerter();
    const embed = alerter._buildAlertEmbed({
      headline: '检测到核异常',
      reason: '原因',
      confidence: 'HIGH',
      actionable: '立即查看仪表盘',
      signals: ['nuke_anomaly'],
      crossCorrelation: '辐射监测',
    }, tgDelta, 'FLASH');

    assert.match(embed.title, /CRUCIX 特急/);
    const names = embed.fields.map((f) => f.name);
    assert.deepEqual(names, ['方向', '置信度', '交叉印证', '💡 建议动作', '信号']);
    assert.equal(embed.fields[0].value, '避险');
    assert.equal(embed.fields[1].value, '🟢 高');
    assert.match(embed.footer.text, /Crucix 情报 · /);
  });

  it('localizes rule-based fallbacks', () => {
    process.env.CRUCIX_LANG = 'zh';
    const alerter = makeAlerter();
    const nuke = alerter._ruleBasedEvaluation([{ key: 'nuke_anomaly', severity: 'critical' }], tgDelta);
    assert.equal(nuke.headline, '检测到核异常');
    assert.match(nuke.reason, /辐射监测器/);
    assert.match(nuke.actionable, /立即查看仪表盘/);
    assert.equal(nuke.crossCorrelation, '辐射监测');
  });

  it('localizes the prediction-market angle', () => {
    process.env.CRUCIX_LANG = 'zh';
    const alerter = makeAlerter();
    assert.match(alerter._kalshiAngle({ ticker: 'USO', type: 'LONG', signals: [] }), /油价高于/);
    assert.match(alerter._kalshiAngle({ ticker: 'GLD', type: 'SHORT', signals: [] }), /金价低于/);
    assert.match(alerter._kalshiAngle({ ticker: 'SPY', type: 'LONG', signals: [] }), /标普高于/);
    assert.match(alerter._kalshiAngle({ ticker: '', type: 'LONG', signals: [] }), /该板块/);
  });

  it('declares every t() key it uses in the locale files', () => {
    const files = ['lib/alerts/commands.mjs', 'lib/alerts/telegram.mjs', 'lib/alerts/discord.mjs', 'server.mjs'];
    for (const file of files) {
      const src = readFileSync(join(ROOT, file), 'utf-8');
      const keys = [...src.matchAll(/(?<![A-Za-z0-9_$])t\('([a-zA-Z0-9_.]+)'/g)].map((m) => m[1]);
      const unknown = [...new Set(keys)].filter((k) => !(k in EN));
      assert.deepEqual(unknown, [], `${file} uses keys missing from en.json: ${unknown.join(', ')}`);
      assert.ok(keys.length > 0, `${file} should use the locale files`);
    }
  });
});

// ─── Dashboard status strings ───
describe('dashboard status strings', () => {
  const html = readFileSync(join(ROOT, 'dashboard', 'public', 'jarvis.html'), 'utf-8');

  it('drives the sweep badge from the locale', () => {
    assert.match(html, /t\('badges\.sweeping', 'SWEEPING\.\.\.'\)/);
    assert.doesNotMatch(html, /badge\.textContent = 'SWEEPING\.\.\.'/);
  });

  it('drives the globe failure hint from the locale', () => {
    assert.match(html, /hint\.textContent = t\('map\.globeFailed', '3D LOAD FAILED · FLAT MODE'\)/);
    assert.doesNotMatch(html, /hint\.textContent = '3D LOAD FAILED/);
  });

  it('drives the projection-toggle hint from the locale', () => {
    assert.doesNotMatch(html, /hint\.textContent = isFlat \? 'SCROLL TO ZOOM/);
    assert.match(html, /t\('map\.scrollToZoom', 'SCROLL TO ZOOM · DRAG TO PAN'\)/);
    assert.match(html, /t\('map\.dragRotate', 'DRAG TO ROTATE · SCROLL TO ZOOM'\)/);
  });

  it('localizes the map control tooltips', () => {
    for (const [id, key] of [['mapZoomIn', 'map.zoomIn'], ['mapZoomOut', 'map.zoomOut'], ['flightToggle', 'map.toggleFlights']]) {
      assert.match(html, new RegExp(`setAttr\\('${id}', 'title', '${key}'`), `${id} tooltip not localized`);
    }
  });
});
