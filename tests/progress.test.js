import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../assets/progress.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}
const fixedNow = () => '2026-12-16T21:00:00.000Z';
const KEY = [1, 0, 2];

test('答完所有题后计算得分并标记完成', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  store.saveAnswer('d1', 0, 1, KEY);
  store.saveAnswer('d1', 1, 3, KEY);
  assert.equal(store.getLesson('d1').done, false);
  const rec = store.saveAnswer('d1', 2, 2, KEY);
  assert.deepEqual(rec, { done: true, answers: [1, 3, 2], score: 2, total: 3, doneAt: fixedNow() });
  assert.deepEqual(store.getLesson('d1'), rec);
});

test('已答的题不能改', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  store.saveAnswer('d1', 0, 1, KEY);
  const rec = store.saveAnswer('d1', 0, 2, KEY);
  assert.deepEqual(rec.answers, [1, null, null]);
});

test('手动标记完成与撤销，不影响得分', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  KEY.forEach((a, i) => store.saveAnswer('d1', i, a, KEY));
  const undone = store.setDone('d1', false);
  assert.equal(undone.done, false);
  assert.equal(undone.doneAt, null);
  assert.equal(undone.score, 3);
  const redone = store.setDone('d1', true);
  assert.equal(redone.done, true);
  assert.equal(redone.doneAt, fixedNow());
});

test('损坏或类型不对的数据返回默认值', () => {
  const store = createStore(memoryStorage({
    'ed:progress': '{oops',
    'ed:words': '{"a":1}',
    'ed:prefs': '[1]',
  }));
  assert.deepEqual(store.allProgress(), {});
  assert.deepEqual(store.getWords(), []);
  assert.deepEqual(store.getPrefs(), { showZh: false, rate: 1, blind: false, loop: false, repeat: 'off' });
});

test('storage 为 null 时仅在本次会话内存中保存', () => {
  const store = createStore(null, { now: fixedNow });
  const rec = store.saveAnswer('d1', 0, 1, KEY);
  assert.deepEqual(rec.answers, [1, null, null]);
  assert.deepEqual(store.getLesson('d1').answers, [1, null, null]);
  assert.equal(store.toggleWord({ word: 'x' }, 'd1'), true);
});

test('storage 为 null：偏好可开可关，测验能算分，收藏可取消', () => {
  const store = createStore(null, { now: fixedNow });
  store.setPrefs({ showZh: true });
  store.setPrefs({ showZh: false });
  assert.equal(store.getPrefs().showZh, false);
  store.saveAnswer('d1', 0, 1, KEY);
  store.saveAnswer('d1', 1, 0, KEY);
  const rec = store.saveAnswer('d1', 2, 0, KEY);
  assert.equal(rec.done, true);
  assert.equal(rec.score, 2);
  assert.equal(rec.total, 3);
  assert.equal(store.toggleWord({ word: 'x' }, 'd1'), true);
  assert.equal(store.toggleWord({ word: 'x' }, 'd1'), false);
});

test('setItem 始终抛错时测验仍能完成', () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem() {} };
  const store = createStore(storage, { now: fixedNow });
  store.saveAnswer('d1', 0, 1, KEY);
  store.saveAnswer('d1', 1, 0, KEY);
  const rec = store.saveAnswer('d1', 2, 2, KEY);
  assert.equal(rec.done, true);
  assert.equal(rec.score, 3);
});

test('setItem 抛错时静默忽略', () => {
  const storage = memoryStorage();
  storage.setItem = () => { throw new Error('QuotaExceeded'); };
  const store = createStore(storage);
  assert.doesNotThrow(() => store.setPrefs({ showZh: true }));
});

test('收藏生词按 word + lessonId 去重，可取消', () => {
  const store = createStore(memoryStorage(), { now: fixedNow, today: () => '2026-12-16' });
  const entry = { word: 'purchase', meaning: '购买' };
  assert.equal(store.toggleWord(entry, 'd1'), true);
  assert.equal(store.toggleWord(entry, 'd2'), true);
  assert.equal(store.isSaved('purchase', 'd1'), true);
  assert.deepEqual(store.getWords()[0], { word: 'purchase', lessonId: 'd1', savedAt: fixedNow(), entry, box: 0, due: '2026-12-16' });
  assert.equal(store.toggleWord(entry, 'd1'), false);
  assert.equal(store.isSaved('purchase', 'd1'), false);
  assert.equal(store.getWords().length, 1);
});

test('偏好与默认值合并', () => {
  const store = createStore(memoryStorage());
  assert.deepEqual(store.setPrefs({ showZh: true }), { showZh: true, rate: 1, blind: false, loop: false, repeat: 'off' });
  assert.deepEqual(store.getPrefs(), { showZh: true, rate: 1, blind: false, loop: false, repeat: 'off' });
});
