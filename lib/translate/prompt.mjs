// Translation prompt + output normalisation.
//
// Two rules drive the design:
//   1. The model must never invent Chinese names for people/places it does not know.
//      Measured on Qwen2.5-Coder-7B, "Luján" came back as 路易斯安那 (Louisiana) and
//      "Labor" as 工党和劳动党 — both confident hallucinations. Unknown proper nouns
//      therefore stay in their original Latin form.
//   2. The model must not drop numbers. A post-check compares the numeric tokens of
//      source and translation; a mismatch downgrades the item to "fallback" so the UI
//      shows the original instead of a wrong figure.

// Bump whenever the system prompt changes: it is part of the cache key, so an
// unchanged version would keep serving translations produced by the old prompt.
export const PROMPT_VERSION = 'zh-news-v4';

// Bump whenever the *acceptance* rules for a translation change — the number guard,
// the script/length heuristics, anything that decides "this line is usable".
// Versions before zh-numbers-2 compared digit strings, so a translation that dropped
// a minus sign, inflated a magnitude or repeated a mantissa was cached as good and
// then served straight from disk without ever being re-checked. Including this in the
// cache key retires those entries instead of trusting them forever.
export const QUALITY_VERSION = 'zh-numbers-2';

const SPECIAL_TOKENS = [
  /<\|im_end\|>/g,
  /<\|im_start\|>/g,
  /<\|endoftext\|>/g,
  /<\/s>/g,
  /<s>/g,
];

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/;

export function isMostlyCjk(text) {
  const s = String(text || '');
  if (!s) return false;
  const cjk = (s.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) || []).length;
  // Count only non-space characters so emoji and URLs do not dilute the ratio.
  const visible = s.replace(/\s+/g, '').length || 1;
  return cjk / visible >= 0.3;
}

export function buildSystemPrompt() {
  return [
    '把英文新闻标题或短讯译成简体中文。规则：',
    '1. 只输出译文，每条一行，格式「序号. 译文」，序号与输入一致。',
    '2. 数字、日期、金额、百分比必须原样保留，不得省略或改写。',
    '3. 人名、地名、机构名有公认中文译名时用译名，否则保留原文拉丁写法，不要音译、不要猜测。',
    '4. 保留 may / reportedly / alleged 等不确定措辞。',
    '5. 原文已是中文则原样返回。',
  ].join('\n');
}

export function buildUserMessage(items) {
  return items.map((text, i) => `${i + 1}. ${String(text || '').replace(/\s+/g, ' ').trim()}`).join('\n');
}

/**
 * Make the quote marks inside a line balance out.
 * Headlines that open with a quoted phrase ("'No area exempt': …") make models
 * emit `无区域可豁免”：…` — the opener is dropped but the closer survives mid-line,
 * or the mirror image `“大规模伤亡事件的可信威胁` with no closing mark at all. Either
 * way edge stripping cannot help, and the card renders a dangling 」/「.
 * The adjacency test keeps real apostrophes in kept-Latin names (O’Brien) intact.
 */
function balanceQuotes(text) {
  const chars = Array.from(String(text || ''));
  const out = [];
  // Indices in `out` of openers still waiting for their closing mark.
  const openers = [];

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (ch === '“' || ch === '‘') {
      openers.push(out.length);
      out.push(ch);
      continue;
    }
    if (ch === '”' || ch === '’') {
      if (openers.length) {
        openers.pop();
        out.push(ch);
        continue;
      }
      const prev = out[out.length - 1] || '';
      const next = chars[i + 1] || '';
      if (/[A-Za-z]/.test(prev) && /[A-Za-z]/.test(next)) out.push(ch);
      continue;
    }
    out.push(ch);
  }

  // Openers that never got closed: drop them, keeping the words they wrapped.
  for (let i = openers.length - 1; i >= 0; i -= 1) out.splice(openers[i], 1);
  return out.join('');
}

/** Strip model chatter that local runtimes leak into `content`. */
export function normaliseLine(line) {
  let out = String(line == null ? '' : line);
  for (const re of SPECIAL_TOKENS) out = out.replace(re, '');
  out = out.trim();
  // Numbering the model repeated inside the line ("1. 1. 译文") — strip any depth.
  out = out.replace(/^(\s*\d+\s*[.、)]\s*)+/, '');
  // Wrapping quotes are the model's habit, not part of the headline: strip only
  // when the *whole* line is wrapped. A quote on just one end is left to
  // balanceQuotes(), which drops it only if nothing ever closes/opens it — a lone
  // closer at the end of "巴西选举“乱局”" is a real quote pair and must survive.
  const lead = /^["'“”‘’]+/;
  const trail = /["'“”‘’]+$/;
  if (lead.test(out) && trail.test(out)) {
    out = out.replace(lead, '').replace(trail, '');
  }
  out = balanceQuotes(out);
  return out.trim();
}

/**
 * Parse a numbered batch response.
 * @returns {{ok:boolean, lines:string[], reason?:string}}
 */
export function parseBatch(raw, expected) {
  const cleaned = String(raw || '')
    .replace(/<\|im_end\|>/g, '')
    .replace(/<\|im_start\|>/g, '');
  const map = new Map();

  for (const line of cleaned.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s*[.、)]\s*(.+)$/.exec(line);
    if (!m) continue;
    const idx = Number(m[1]);
    const text = normaliseLine(m[2]);
    if (!idx || !text) continue;
    if (!map.has(idx)) map.set(idx, text);
  }

  const lines = [];
  for (let i = 1; i <= expected; i += 1) {
    if (!map.has(i)) {
      return { ok: false, lines: [], reason: `missing line ${i} of ${expected}` };
    }
    lines.push(map.get(i));
  }

  if (map.size > expected) {
    return { ok: false, lines: [], reason: `expected ${expected} lines, got ${map.size}` };
  }

  return { ok: true, lines };
}

// ── Numeric guard ────────────────────────────────────────────────────────────────
//
// Compares every *occurrence* of a number, not the set of digit strings: a headline
// with two different "3"s ($3bn and $3m) used to pass as long as one "3" survived
// somewhere. Each occurrence is normalised to a signed amount — mantissa × magnitude,
// with the percent sign kept — and matched one-to-one against the translation.
//
// This catches the mistakes that change a figure: a dropped minus sign, a magnitude
// that turned 3 million into 3 billion, a "5 people" that became "5万". It is a
// plausibility filter, not a semantic check: it cannot see that 5 became 5亿 in a
// sentence where the source had no magnitude at all, and it does not certify that the
// translation means the same thing. A miss must therefore fall back to the original,
// which is the contract in the UI.

const FACTOR = {
  亿: 1e8, 千万: 1e7, 百万: 1e6, 万: 1e4, 千: 1e3,
  bn: 1e9, billion: 1e9, m: 1e6, million: 1e6, b: 1e9, k: 1e3, thousand: 1e3,
};

// A sign only counts when the character before it is not part of a number, otherwise
// the hyphens in "2026-11-13" or "10-15" would read as minus signs and every Chinese
// date written as "2026年11月13日" would look like a mangled number.
const NUMBER_RE = new RegExp(
  '(?<![\\d.])' +                              // no sign directly after a digit
  '([-\\u2212\\u2013\\u2014])?\\s*' +          // -, −, –, —
  '(\\d[\\d,]*(?:\\.\\d+)?)\\s*' +             // 1,940 / 3.5
  '(?:(亿|千万|百万|万|千)|(bn|billion|million|thousand)\\b|([mbk])(?![a-zA-Z])|(%|％))?',
  'gi',
);

// "10:00" is not two numbers. Clock times are removed from both sides before
// comparison so a Chinese "10时" does not have to reproduce the ":00".
const CLOCK_RE = /\b\d{1,2}[:：]\d{2}(?:[:：]\d{2})?\b/g;

function stripClocks(text) {
  return String(text || '').replace(CLOCK_RE, ' ');
}

/** Every number in `text`, normalised to a signed amount. */
export function extractNumbers(text) {
  const out = [];
  const source = stripClocks(text);
  for (const m of source.matchAll(NUMBER_RE)) {
    const base = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(base)) continue;
    const unit = m[3] || m[4] || m[5] || m[6] || '';
    const percent = unit === '%' || unit === '％';
    const factor = percent ? 1 : (FACTOR[unit.toLowerCase()] || 1);
    const sign = m[1] ? -1 : 1;
    out.push({
      value: sign * base * factor,
      negative: sign < 0,
      percent,
      // Position of the digits, for the negation-cue lookback.
      index: m.index + m[0].indexOf(m[2]),
      raw: m[0].trim(),
    });
  }
  return out;
}

// Chinese often carries the minus sign in a verb ("下跌 5%") instead of a glyph.
// Dropping the sign is only accepted when such a cue sits right before the figure.
const NEGATION_CUE = /(下跌|下降|减少|降低|下滑|回落|亏损|赤字|负增长|跌|降|减|缩|负)/;

function hasNegationCue(text, index) {
  const window = String(text || '').slice(Math.max(0, index - 12), index);
  return NEGATION_CUE.test(window);
}

function sameValue(a, b) {
  return Math.abs(a - b) <= Math.max(1, Math.abs(b) * 1e-9);
}

/**
 * Every number in the source must survive into the translation, occurrence by
 * occurrence. Extra numbers in the translation are allowed (Chinese adds counters such
 * as "一起", and dates get written out); missing, re-signed or re-scaled ones are not.
 */
export function numbersPreserved(source, translated) {
  const wanted = extractNumbers(source);
  if (!wanted.length) return true;

  const got = extractNumbers(translated);
  const used = new Set();

  for (const want of wanted) {
    let hit = -1;
    for (let i = 0; i < got.length; i += 1) {
      if (used.has(i)) continue;
      const cand = got[i];
      if (cand.percent !== want.percent) continue;
      if (cand.negative !== want.negative) continue;
      if (!sameValue(Math.abs(cand.value), Math.abs(want.value))) continue;
      hit = i;
      break;
    }

    // Second pass for a dropped minus sign with a negation verb in front of it.
    if (hit < 0 && want.negative) {
      for (let i = 0; i < got.length; i += 1) {
        if (used.has(i)) continue;
        const cand = got[i];
        if (cand.percent !== want.percent) continue;
        if (!sameValue(Math.abs(cand.value), Math.abs(want.value))) continue;
        if (!hasNegationCue(translated, cand.index)) continue;
        hit = i;
        break;
      }
    }

    if (hit < 0) return false;
    used.add(hit);
  }

  return true;
}

/** Reject outputs that are clearly not a translation (empty, echo, runaway). */
export function looksLikeTranslation(source, translated) {
  const src = String(source || '').trim();
  const dst = String(translated || '').trim();
  if (!dst) return false;
  if (dst.length > Math.max(40, src.length * 3)) return false;
  if (!CJK.test(dst) && !isMostlyCjk(src)) return false;
  return true;
}
