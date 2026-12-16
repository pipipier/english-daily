import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, nextReview, isDue, streak, INTERVALS } from '../assets/study.js';
import { createStore } from '../assets/progress.js';

function memoryStorage() {
  const data = {};
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}

test('addDays 跨月跨年', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('认识：升一格，按间隔推迟；不认识：回到第 0 格，明天再来', () => {
  assert.deepEqual(nextReview({ box: 0 }, true, '2026-12-16'), { box: 1, due: addDays('2026-12-16', INTERVALS[1]) });
  assert.deepEqual(nextReview({ box: 3 }, false, '2026-12-16'), { box: 0, due: '2026-12-17' });
  const top = INTERVALS.length - 1;
  assert.equal(nextReview({ box: top }, true, '2026-12-16').box, top);
  assert.deepEqual(nextReview({}, true, '2026-12-16').box, 1); // 旧数据没有 box
});

test('没有 due 的旧生词算作今天到期', () => {
  assert.equal(isDue({}, '2026-12-16'), true);
  assert.equal(isDue({ due: '2026-12-16' }, '2026-12-16'), true);
  assert.equal(isDue({ due: '2026-12-17' }, '2026-12-16'), false);
});

test('连续天数：从今天往回数；今天还没学就从昨天数', () => {
  assert.equal(streak([], '2026-12-16'), 0);
  assert.equal(streak(['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-16'), 3);
  assert.equal(streak(['2026-12-14', '2026-12-15'], '2026-12-16'), 2);
  assert.equal(streak(['2026-12-13', '2026-12-15', '2026-12-16'], '2026-12-16'), 2);
  assert.equal(streak(['2026-12-14'], '2026-12-16'), 0);
});

const opts = { now: () => '2026-12-16T09:00:00.000Z', today: () => '2026-12-16' };

test('收藏的新词今天到期；复习后更新并记录学习日', () => {
  const store = createStore(memoryStorage(), opts);
  store.toggleWord({ word: 'notice' }, 'd1');
  assert.equal(store.dueWords().length, 1);
  store.reviewWord('notice', 'd1', true);
  assert.equal(store.dueWords().length, 0);
  assert.equal(store.getWords()[0].box, 1);
  assert.deepEqual(store.studyDays(), ['2026-12-16']);
});

test('完成测验记录学习日', () => {
  const store = createStore(memoryStorage(), opts);
  store.saveAnswer('d1', 0, 0, [0]);
  assert.deepEqual(store.studyDays(), ['2026-12-16']);
  assert.equal(store.getStreak(), 1);
});

test('错题：答错记录，同一题不重复；重做答对后移除', () => {
  const store = createStore(memoryStorage(), opts);
  const q = { question: 'Q?', options: ['a', 'b'], answer: 1, explanation: 'e' };
  store.addMistake('d1', 0, q, 0);
  store.addMistake('d1', 0, q, 0);
  assert.equal(store.getMistakes().length, 1);
  assert.deepEqual(store.getMistakes()[0], { lessonId: 'd1', qIndex: 0, ...q, chosen: 0, at: opts.now() });
  store.resolveMistake('d1', 0);
  assert.equal(store.getMistakes().length, 0);
});
