import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidId, audioUrl, lessonUrl, neighborsOf } from '../assets/data.js';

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

test('分类：新闻和其它文章；没写 category 的算其它文章，返回首页时回到对应的栏', async () => {
  const { categoryOf, inCategory, homeUrl } = await import('../assets/data.js');
  assert.equal(categoryOf({ category: 'news' }), 'news');
  assert.equal(categoryOf({ category: 'article' }), 'article');
  assert.equal(categoryOf({ id: '2026-12-15' }), 'article');
  assert.equal(categoryOf({ category: 'weird' }), 'article');
  const ls = [{ id: 'a', category: 'news' }, { id: 'b' }, { id: 'c', category: 'article' }];
  assert.deepEqual(inCategory(ls, 'news').map((l) => l.id), ['a']);
  assert.deepEqual(inCategory(ls, 'article').map((l) => l.id), ['b', 'c']);
  assert.equal(homeUrl('news'), './');
  assert.equal(homeUrl('article'), './#article');
});

test('neighborsOf 给出列表里的上一篇和下一篇，到头或找不到时是 null', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }));
  assert.deepEqual(neighborsOf([a, b, c], 'b'), { prev: a, next: c });
  assert.deepEqual(neighborsOf([a, b, c], 'a'), { prev: null, next: b });
  assert.deepEqual(neighborsOf([a, b, c], 'c'), { prev: b, next: null });
  assert.deepEqual(neighborsOf([a, b, c], 'x'), { prev: null, next: null });
});
