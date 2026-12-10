// Localized text builders for the two-way bot commands (/status, /brief).
//
// Why this lives outside server.mjs: the command handlers used to be inline
// closures registered at startup, so their wording could only be checked by
// talking to a real Telegram/Discord bot. Extracting the formatting keeps the
// handlers thin and makes the rendered text testable without credentials.

import { t } from '../i18n.mjs';

const DIRECTION_KEYS = {
  'risk-off': 'delta.riskOff',
  'risk-on': 'delta.riskOn',
  'mixed': 'delta.mixed',
};

/**
 * Markup wrapper so the same text works for both chat platforms.
 * Telegram (legacy Markdown) uses *bold*, Discord uses **bold**.
 * @param {'telegram'|'discord'} style
 * @param {string} text
 */
function bold(style, text) {
  return style === 'discord' ? `**${text}**` : `*${text}*`;
}

/**
 * Translate a delta direction, falling back to the raw upper-cased value.
 * @param {string} direction - e.g. 'risk-off'
 * @returns {string}
 */
export function directionLabel(direction) {
  const key = DIRECTION_KEYS[direction];
  if (key) return t(key);
  return String(direction || '').toUpperCase();
}

/**
 * Translate a confidence level, falling back to the raw upper-cased value.
 * @param {string} confidence - 'HIGH' | 'MEDIUM' | 'LOW'
 * @returns {string}
 */
export function confidenceLabel(confidence) {
  const raw = String(confidence || 'medium');
  const key = `alerts.confidence.${raw.toLowerCase()}`;
  const label = t(key);
  return label === key ? raw.toUpperCase() : label;
}

/**
 * Translate an alert tier name, falling back to the raw upper-cased value.
 * @param {string} tier - 'FLASH' | 'PRIORITY' | 'ROUTINE'
 * @returns {string}
 */
export function tierLabel(tier) {
  const raw = String(tier || '');
  const key = `alerts.tiers.${raw.toLowerCase()}.label`;
  const label = t(key);
  return label === key ? raw.toUpperCase() : label;
}

/**
 * Format a millisecond timestamp as the chat time string (HH:MM:SS + UTC).
 * The clock format itself is intentionally left to the platform default —
 * the plan keeps the project's existing time format.
 * @param {number|string|Date} value
 */
function clockTime(value) {
  return `${new Date(value).toLocaleTimeString()} UTC`;
}

/**
 * Build the /status reply.
 * @param {object} ctx
 * @param {number} ctx.uptimeSeconds
 * @param {string|null} ctx.lastSweepTime - ISO timestamp of the last completed sweep
 * @param {number|null} ctx.nextSweepMs - epoch ms of the next scheduled sweep
 * @param {boolean} ctx.sweepInProgress
 * @param {number} ctx.sourcesOk
 * @param {number} ctx.sourcesTotal
 * @param {number} ctx.sourcesFailed
 * @param {boolean} ctx.llmEnabled
 * @param {string|null} ctx.llmName
 * @param {number} ctx.sseClients
 * @param {string} ctx.dashboardUrl
 * @param {object} [opts]
 * @param {'telegram'|'discord'} [opts.style]
 * @returns {string}
 */
export function buildStatusMessage(ctx, { style = 'telegram' } = {}) {
  const {
    uptimeSeconds = 0,
    lastSweepTime = null,
    nextSweepMs = null,
    sweepInProgress = false,
    sourcesOk = 0,
    sourcesTotal = 0,
    sourcesFailed = 0,
    llmEnabled = false,
    llmName = null,
    sseClients = 0,
    dashboardUrl = '',
  } = ctx || {};

  const hours = Math.floor(uptimeSeconds / 3600);
  const minutes = Math.floor((uptimeSeconds % 3600) / 60);

  const sourcesValue = t('bot.status.sourcesValue', { ok: sourcesOk, total: sourcesTotal });
  // The leading space lives in the en value so zh can follow the full-width
  // parenthesis without a stray half-width gap.
  const failedSuffix = sourcesFailed > 0
    ? t('bot.status.failedValue', { count: sourcesFailed })
    : '';

  return [
    bold(style, t('bot.status.title')),
    '',
    `${t('bot.status.uptime')}: ${t('bot.status.uptimeValue', { h: hours, m: minutes })}`,
    `${t('bot.status.lastSweep')}: ${lastSweepTime ? clockTime(lastSweepTime) : t('bot.status.never')}`,
    `${t('bot.status.nextSweep')}: ${nextSweepMs ? clockTime(nextSweepMs) : t('bot.status.pending')}`,
    `${t('bot.status.sweepInProgress')}: ${sweepInProgress ? t('bot.status.yes') : t('bot.status.no')}`,
    `${t('bot.status.sources')}: ${sourcesValue}${failedSuffix}`,
    `${t('bot.status.llm')}: ${llmEnabled ? `${t('bot.status.enabled')} ${llmName || ''}`.trim() : t('bot.status.disabled')}`,
    `${t('bot.status.sseClients')}: ${sseClients}`,
    `${t('bot.status.dashboard')}: ${dashboardUrl}`,
  ].join('\n');
}

/**
 * Build the /brief reply.
 * @param {object} ctx
 * @param {Date} [ctx.now]
 * @param {string|null} ctx.direction - delta direction ('risk-off' | 'risk-on' | 'mixed')
 * @param {number} ctx.totalChanges
 * @param {number} ctx.criticalChanges
 * @param {object} ctx.vix - { value }
 * @param {object|null} ctx.hy - { value }
 * @param {object} ctx.energy - { wti, brent, natgas }
 * @param {object} ctx.metals - { gold, silver }
 * @param {number} ctx.osintUrgentCount
 * @param {number} ctx.osintTotalPosts
 * @param {string[]} ctx.urgentSamples
 * @param {Array<{type: string, title: string}>} ctx.ideas
 * @param {object} [opts]
 * @param {'telegram'|'discord'} [opts.style]
 * @returns {string}
 */
export function buildBriefMessage(ctx, { style = 'telegram' } = {}) {
  const {
    now = new Date(),
    direction = null,
    totalChanges = 0,
    criticalChanges = 0,
    vix = null,
    hy = null,
    energy = {},
    metals = {},
    osintUrgentCount = 0,
    osintTotalPosts = 0,
    urgentSamples = [],
    ideas = [],
  } = ctx || {};

  const stamp = now.toISOString().replace('T', ' ').substring(0, 19);
  const sections = [
    bold(style, t('bot.brief.title')),
    `_${stamp} UTC_`,
    '',
  ];

  if (direction) {
    const dirEmoji = { 'risk-off': '📉', 'risk-on': '📈', 'mixed': '↔️' }[direction] || '↔️';
    sections.push(
      `${dirEmoji} ${t('bot.brief.direction')}: ${bold(style, directionLabel(direction))} `
      + `| ${totalChanges} ${t('bot.brief.changes')}, ${criticalChanges} ${t('bot.brief.criticalChanges')}`
    );
    sections.push('');
  }

  if (vix || energy.wti || metals.gold || metals.silver) {
    sections.push(`📊 VIX: ${vix?.value || '--'} | WTI: $${energy.wti || '--'} | Brent: $${energy.brent || '--'}`);
    sections.push(`   Gold: $${metals.gold || '--'} | Silver: $${metals.silver || '--'}${hy ? ` | HY Spread: ${hy.value}` : ''}`);
    sections.push(`   NatGas: $${energy.natgas || '--'}`);
    sections.push('');
  }

  if (osintUrgentCount > 0) {
    sections.push(
      `${t('bot.brief.osint')}: ${osintUrgentCount} ${t('bot.brief.urgentSignals')}, `
      + `${osintTotalPosts} ${t('bot.brief.totalPosts')}`
    );
    for (const sample of urgentSamples.slice(0, 2)) {
      sections.push(`  • ${sample}`);
    }
    sections.push('');
  }

  if (ideas.length > 0) {
    // The trailing colon lives inside the locale value so zh can use the
    // full-width form without the caller hard-coding punctuation. The emoji
    // stays outside the bold markers, matching the upstream layout.
    sections.push(`💡 ${bold(style, t('bot.brief.topIdeas'))}`);
    for (const idea of ideas) {
      const emoji = idea.type === 'long' ? '📈' : idea.type === 'hedge' ? '🛡️' : '👁️';
      sections.push(`  ${emoji} ${idea.title}`);
    }
  }

  return sections.join('\n');
}
