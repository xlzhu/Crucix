import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  PROMPT_VERSION,
  buildSystemPrompt,
  buildUserMessage,
  normaliseLine,
  parseBatch,
  numbersPreserved,
  looksLikeTranslation,
  isMostlyCjk,
} from '../lib/translate/prompt.mjs';

describe('translation prompt', () => {
  it('keeps the proper-noun rule in the prompt', () => {
    const prompt = buildSystemPrompt();
    assert.match(prompt, /保留原文拉丁写法/);
    assert.match(prompt, /数字/);
    assert.match(prompt, /已是中文/);
    assert.equal(PROMPT_VERSION, 'zh-news-v4');
  });

  it('numbers the batch so replies can be aligned by index', () => {
    const msg = buildUserMessage(['First line', 'Second   line']);
    assert.equal(msg, '1. First line\n2. Second line');
  });

  it('strips special tokens and wrapping quotes from model output', () => {
    assert.equal(normaliseLine('1. “你好”<|im_end|>'), '你好');
    assert.equal(normaliseLine('2. 1. 重复编号'), '重复编号');
    assert.equal(normaliseLine('  <|im_end|>  '), '');
  });

  // Headlines that open with a quoted phrase make models drop the opener but keep
  // the closer, producing 「无区域可豁免”：…」 — unbalanced once rendered.
  it('drops a closing quote that lost its opener mid-line', () => {
    assert.equal(normaliseLine('无区域可豁免”：澳大利亚工党寻求节支'), '无区域可豁免：澳大利亚工党寻求节支');
    assert.equal(normaliseLine('无区域例外”'), '无区域例外');
  });

  it('keeps a balanced quoted phrase inside the line', () => {
    assert.equal(normaliseLine('“完全封闭”的政策'), '“完全封闭”的政策');
    assert.equal(normaliseLine('安全还是“恐吓”？'), '安全还是“恐吓”？');
    assert.equal(normaliseLine('⚡️ 巴西选举“乱局”'), '⚡️ 巴西选举“乱局”');
  });

  it('drops an opening quote that is never closed', () => {
    assert.equal(
      normaliseLine('美国使馆警告存在“大规模伤亡事件的可信威胁'),
      '美国使馆警告存在大规模伤亡事件的可信威胁',
    );
  });

  it('does not eat apostrophes inside kept-Latin names', () => {
    assert.equal(normaliseLine('O’Brien 称将辞职'), 'O’Brien 称将辞职');
  });

  it('parses a well-formed batch', () => {
    const raw = '1. 第一条\n2. 第二条<|im_end|>';
    const parsed = parseBatch(raw, 2);
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.lines, ['第一条', '第二条']);
  });

  it('reports a missing line instead of silently shifting translations', () => {
    const parsed = parseBatch('1. 只有一条', 2);
    assert.equal(parsed.ok, false);
    assert.match(parsed.reason, /missing line 2/);
  });

  it('rejects extra lines so indexes cannot drift', () => {
    const parsed = parseBatch('1. 一\n2. 二\n3. 三', 2);
    assert.equal(parsed.ok, false);
    assert.match(parsed.reason, /expected 2 lines/);
  });

  it('normalises thousands separators when comparing numbers', () => {
    assert.equal(numbersPreserved('fired 1,940 drones', '发射了 1940 架无人机'), true);
    assert.equal(numbersPreserved('fired 1,940 drones', '发射了 若干架无人机'), false);
    assert.equal(numbersPreserved('no digits here', '没有数字'), true);
  });

  // "$50m" is written "5000万" in Chinese: same amount, different notation. A raw
  // digit comparison would call that a lost number and drop a good translation.
  it('compares abbreviated magnitudes as amounts, not digit strings', () => {
    assert.equal(numbersPreserved('a $50m deal', '一笔5000万美元的交易'), true);
    assert.equal(numbersPreserved('posts $3bn profit', '公布30亿美元利润'), true);
    assert.equal(numbersPreserved('posts $3bn profit', '公布3亿美元利润'), false);
    assert.equal(numbersPreserved('budget of 800m', '预算8亿'), true);
    assert.equal(numbersPreserved('worth 2.5bn', '价值25亿'), true);
  });

  it('still rejects a mangled plain number', () => {
    assert.equal(numbersPreserved('12 killed in blast', '爆炸造成12人死亡'), true);
    assert.equal(numbersPreserved('12 killed in blast', '爆炸造成21人死亡'), false);
    assert.equal(numbersPreserved('he said 50 people died', '他表示有5000人死亡'), false);
  });

  // F11 — the guard compared digit strings, so a sign, a magnitude or a repeated
  // mantissa could change the figure without being noticed. Each row below used to
  // pass; the last argument is what the guard must answer now.
  it('catches a dropped minus sign', () => {
    assert.equal(numbersPreserved('Change: -5%', '变化：5%'), false);
    assert.equal(numbersPreserved('Change: -5%', '变化：-5%'), true);
    // Chinese carries the sign in a verb; that is not a lost number.
    assert.equal(numbersPreserved('Change: -5%', '下跌5%'), true);
  });

  it('catches a magnitude that was inflated', () => {
    assert.equal(numbersPreserved('Budget $3bn and aid $3m', '预算30亿美元，援助30亿美元'), false);
    assert.equal(numbersPreserved('Budget $3bn and aid $3m', '预算30亿美元，援助300万美元'), true);
  });

  it('catches a count that gained a magnitude', () => {
    assert.equal(numbersPreserved('5 people injured', '5万人受伤'), false);
    assert.equal(numbersPreserved('5 people injured', '5人受伤'), true);
  });

  it('counts occurrences instead of unique digit strings', () => {
    // Two "3"s of different size: one surviving "3" must not satisfy both.
    assert.equal(numbersPreserved('3 dead, 3 million displaced', '3人死亡，30万人流离失所'), false);
    assert.equal(numbersPreserved('3 dead, 3 million displaced', '3人死亡，300万人流离失所'), true);
  });

  it('does not read dates, ranges or clock times as signed numbers', () => {
    assert.equal(numbersPreserved('On 2026-11-13 at 10:00', '2026年11月13日10时'), true);
    assert.equal(numbersPreserved('hit 10-15 sites', '打击了10至15个地点'), true);
  });

  it('flags outputs that are echo or runaway text', () => {
    assert.equal(looksLikeTranslation('Some headline', 'Some headline'), false);
    assert.equal(looksLikeTranslation('Some headline', '一些标题'), true);
    assert.equal(looksLikeTranslation('Some headline', ''), false);
    assert.equal(looksLikeTranslation('Some headline', '很长的解释'.repeat(40)), false);
  });

  it('detects Chinese source text so it is not translated twice', () => {
    assert.equal(isMostlyCjk('乌克兰称俄军发射了 1940 架无人机'), true);
    assert.equal(isMostlyCjk('Ukraine says Russia fired 1940 drones'), false);
  });
});
