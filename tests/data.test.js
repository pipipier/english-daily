import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidId, audioUrl, lessonUrl } from '../assets/data.js';

test('isValidId 只接受 YYYY-MM-DD', () => {
  assert.equal(isValidId('2026-12-16'), true);
  assert.equal(isValidId('2026-12-1'), false);
  assert.equal(isValidId('../index'), false);
  assert.equal(isValidId(null), false);
});

test('URL 拼接', () => {
  assert.equal(audioUrl('2026-12-16', 'audio.mp3'), 'output/2026-12-16/audio.mp3');
  assert.equal(lessonUrl('2026-12-16'), 'lesson.html?id=2026-12-16');
});
