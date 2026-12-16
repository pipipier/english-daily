import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentSentence } from '../assets/text.js';

test('没有短语时整句一段', () => {
  assert.deepEqual(segmentSentence('Hello there.'), [{ text: 'Hello there.', phrase: null }]);
});

test('不区分大小写匹配，保留原文大小写', () => {
  const en = 'Think about the last time you bought a coffee.';
  const phrases = [{ text: 'think about' }, { text: 'the last time' }];
  assert.deepEqual(segmentSentence(en, phrases), [
    { text: 'Think about', phrase: 0 },
    { text: ' ', phrase: null },
    { text: 'the last time', phrase: 1 },
    { text: ' you bought a coffee.', phrase: null },
  ]);
});

test('按出现位置排序，匹配不到、空文本、重叠的短语被跳过', () => {
  const en = 'We give up too easily.';
  const phrases = [{ text: 'easily' }, { text: 'missing' }, { text: '' }, { text: 'give up' }, { text: 'up too' }];
  assert.deepEqual(segmentSentence(en, phrases), [
    { text: 'We ', phrase: null },
    { text: 'give up', phrase: 3 },
    { text: ' too ', phrase: null },
    { text: 'easily', phrase: 0 },
    { text: '.', phrase: null },
  ]);
});
