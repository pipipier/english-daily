import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, findSentenceAt, formatTime } from '../assets/timeline.js';

const article = {
  paragraphs: [
    { sentences: [{ id: 'p1s1', audio: { start: 6.0, end: 8.0 } }, { id: 'p1s2', audio: { start: 8.5, end: 10.0 } }] },
    { sentences: [{ id: 'p2s1' }, { id: 'p2s2', audio: { start: 11.0, end: 13.0 } }] },
  ],
};

test('buildTimeline 跳过没有音频时间的句子', () => {
  assert.deepEqual(buildTimeline(article), [
    { id: 'p1s1', start: 6.0, end: 8.0 },
    { id: 'p1s2', start: 8.5, end: 10.0 },
    { id: 'p2s2', start: 11.0, end: 13.0 },
  ]);
});

test('findSentenceAt 边界', () => {
  const tl = buildTimeline(article);
  assert.equal(findSentenceAt(tl, 0), null);       // 第一句之前（标题、AI 提示）
  assert.equal(findSentenceAt(tl, 6.0), 'p1s1');
  assert.equal(findSentenceAt(tl, 8.2), 'p1s1');   // 句间停顿保持上一句
  assert.equal(findSentenceAt(tl, 9), 'p1s2');
  assert.equal(findSentenceAt(tl, 20), 'p2s2');    // 最后一句之后
  assert.equal(findSentenceAt([], 5), null);
});

test('formatTime', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(142.977), '2:22');
  assert.equal(formatTime(NaN), '0:00');
  assert.equal(formatTime(undefined), '0:00');
});
