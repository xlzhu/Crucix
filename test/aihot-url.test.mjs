import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAihotUrl, isClickableAihotRole } from '../lib/aihot/url.mjs';

test('A3-URL-01 四类角色基本判定', () => {
  assert.equal(classifyAihotUrl('https://aihot.news/items/abc').role, 'self');
  assert.equal(classifyAihotUrl('https://aihot.news/story/647b0945').role, 'story');
  assert.equal(classifyAihotUrl('https://aihot.news/stories/647b0945').role, 'story');
  assert.equal(classifyAihotUrl('https://www.anthropic.com/news/x').role, 'external');
  assert.equal(classifyAihotUrl('https://aihot.news.evil.com/x').role, 'external');
});

test('A3-URL-02 伪装域名用 hostname 精确比较', () => {
  assert.equal(classifyAihotUrl('https://aihot.news.evil.com/x').role, 'external', '后缀伪装不得判 self');
  assert.equal(classifyAihotUrl('https://evil.com/?u=aihot.news').role, 'external', '查询串含域名不得判 self');
  assert.equal(classifyAihotUrl('https://aihot.news@evil.com/x').role, 'text', 'userinfo 降级');
});

test('A3-URL-03 userinfo / 非 https / 危险协议降级 text', () => {
  for (const u of [
    'https://user:pass@aihot.news/x',
    'http://aihot.news/x',
    'javascript:alert(1)',
    'data:text/html,x',
    'blob:https://aihot.news/x',
    '//aihot.news/x',
    'not a url',
  ]) {
    assert.equal(classifyAihotUrl(u).role, 'text', `${u} 应为 text`);
  }
});

test('A3-URL-04 text 角色保留原文，clickable 判定正确', () => {
  const r = classifyAihotUrl('javascript:alert(1)');
  assert.equal(r.url, 'javascript:alert(1)');
  assert.equal(isClickableAihotRole('text'), false);
  assert.equal(isClickableAihotRole('self'), true);
  assert.equal(isClickableAihotRole('story'), true);
  assert.equal(isClickableAihotRole('external'), true);
});

test('A3-URL-05 空值与类型防御', () => {
  assert.equal(classifyAihotUrl('').role, 'text');
  assert.equal(classifyAihotUrl(null).role, 'text');
  assert.equal(classifyAihotUrl(undefined).role, 'text');
});
