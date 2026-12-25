import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { collectWords, sameMeaning, pickRound, makeQuestion } from '../assets/drill.js';
import { createStore } from '../assets/progress.js';

const article = {
  vocabulary: [
    { word: 'veto', pos: 'v.', meaning: '否决', example: 'x' },
    { word: 'hit back', pos: 'phr.', meaning: '反击，回击' },
  ],
  paragraphs: [{ sentences: [
    { en: 'China hit back.', phrases: [{ text: 'Hit back', pos: 'phr.', meaning: '反击' }, { text: 'such as', pos: 'phr.', meaning: '例如', note: 'n' }, { text: 'law', pos: 'n.', meaning: '法律' }] },
    { en: 'Fruit such as apples.', phrases: [{ text: 'such as', pos: 'phr.', meaning: '例如' }] },
  ] }],
};

test('collectWords：单词来自生词表，短语合并生词表和句子里的短语，去重', () => {
  const { words, phrases } = collectWords(article);
  assert.deepEqual(words.map((w) => w.word), ['veto']);
  assert.deepEqual(phrases.map((w) => w.word), ['hit back', 'such as']);
  assert.equal(phrases[1].example, 'China hit back.');
  assert.deepEqual(collectWords({}), { words: [], phrases: [] });
});

test('sameMeaning：有共同义项就算相同，忽略括号', () => {
  assert.equal(sameMeaning('批准，通过', '批准，同意'), true);
  assert.equal(sameMeaning('（政府）机构', '机构'), true);
  assert.equal(sameMeaning('否决', '禁令'), false);
});

test('pickRound：优先出还没掌握的，都掌握了就全部重来', () => {
  const items = ['a', 'b', 'c'].map((word) => ({ word }));
  assert.deepEqual(pickRound(items, { a: true }, 10).map((i) => i.word).sort(), ['b', 'c']);
  assert.equal(pickRound(items, { a: true, b: true, c: true }, 2).length, 2);
});

test('真实课程：每题恰好一个正确答案，选项不重复', () => {
  for (const id of readdirSync('output').filter((d) => /^\d/.test(d))) {
    const { words, phrases } = collectWords(JSON.parse(readFileSync(`output/${id}/article.json`)));
    const all = [...words, ...phrases];
    assert.ok(words.length >= 8 && phrases.length >= 5, id);
    for (const item of all) for (const toZh of [true, false]) {
      const q = makeQuestion(item, all, { toZh });
      assert.equal(q.options.length, 4, `${id} ${item.word}`);
      assert.equal(new Set(q.options.map((o) => o.label)).size, 4);
      assert.equal(q.options.filter((o) => o.correct).length, 1);
      for (const o of q.options) if (!o.correct) assert.equal(sameMeaning(o.item.meaning, item.meaning), false);
    }
  }
});

test('store：测试结果按课保存，答错会取消已掌握', () => {
  const m = new Map();
  const s = createStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
  assert.deepEqual(s.getKnown('d'), {});
  s.setKnown('d', 'veto', true);
  assert.deepEqual(s.getKnown('d'), { veto: true });
  s.setKnown('d', 'veto', false);
  assert.deepEqual(s.getKnown('d'), {});
});

test('easy：不分大小写、跨课程生效，可以恢复，最近标的在前', () => {
  const m = new Map();
  let t = 0;
  const s = createStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, { now: () => `2026-12-25T00:00:0${t++}Z` });
  assert.equal(s.isEasy('veto'), false);
  s.setEasy({ word: 'Hit back', meaning: '反击' }, true);
  s.setEasy({ word: 'constructor', meaning: '构造' }, true);
  assert.equal(s.isEasy('hit back'), true);
  assert.equal(s.isEasy('toString'), false);
  assert.deepEqual(s.getEasy().map((w) => w.word), ['constructor', 'Hit back']);
  s.setEasy({ word: 'hit back' }, false);
  assert.equal(s.isEasy('Hit back'), false);
});
