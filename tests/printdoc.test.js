import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circled, markVocab } from '../assets/printdoc.js';

test('圈号：1–50 用圈数字，之后用 (n)', () => {
  assert.equal(circled(1), '①');
  assert.equal(circled(20), '⑳');
  assert.equal(circled(21), '㉑');
  assert.equal(circled(35), '㉟');
  assert.equal(circled(36), '㊱');
  assert.equal(circled(50), '㊿');
  assert.equal(circled(51), '(51)');
});

test('重点词加粗：整词匹配、识别常见变形、每个词只标第一次', () => {
  const seen = new Set();
  const words = ['stimulate', 'wander', 'drawback', 'address'];
  assert.deepEqual(markVocab('When the mind is not stimulated, it begins to wander.', words, seen), [
    { text: 'When the mind is not ' }, { text: 'stimulated', bold: true },
    { text: ', it begins to ' }, { text: 'wander', bold: true }, { text: '.' },
  ]);
  assert.deepEqual(markVocab('The mind may wander and wanderers roam.', words, seen), [{ text: 'The mind may wander and wanderers roam.' }]);
  assert.deepEqual(markVocab('It could have Drawbacks.', words, seen), [
    { text: 'It could have ' }, { text: 'Drawbacks', bold: true }, { text: '.' },
  ]);
  assert.deepEqual(markVocab('It needs to be addressed.', words, seen), [
    { text: 'It needs to be ' }, { text: 'addressed', bold: true }, { text: '.' },
  ]);
});
