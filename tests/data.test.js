import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidId, audioUrl, lessonUrl } from '../assets/data.js';

test('isValidId 接受 YYYY-MM-DD 和可选后缀', () => {
  assert.equal(isValidId('2026-12-16'), true);
  assert.equal(isValidId('2026-12-16-b1'), true);
  assert.equal(isValidId('2026-12-16-b1_x'), true);
  assert.equal(isValidId('2026-12-1'), false);
  assert.equal(isValidId('2026-12-16-'), false);
  assert.equal(isValidId('2026-12-16b1'), false);
  assert.equal(isValidId('2026-12-16-../x'), false);
  assert.equal(isValidId('2026-12-16-a.b'), false);
  assert.equal(isValidId('../index'), false);
  assert.equal(isValidId(null), false);
});

test('URL 拼接', () => {
  assert.equal(audioUrl('2026-12-16', 'audio.mp3'), 'output/2026-12-16/audio.mp3');
  assert.equal(lessonUrl('2026-12-16'), 'lesson.html?id=2026-12-16');
});
