// 学习记录：全部存在浏览器 localStorage，键名前缀 ed:
// 存储不可用或数据损坏时返回默认值，写入失败静默忽略。
import { localDate, nextReview, isDue } from './study.js';

const PREFIX = 'ed:';
const LANGS = ['en', 'both', 'zh']; // 正文显示：英文 / 中英文 / 中文
const DEFAULT_PREFS = { lang: 'en', rate: 1, blind: false, loop: false, repeat: 'off' };

export function defaultStorage() {
  try {
    const s = globalThis.localStorage;
    s.setItem(PREFIX + 'probe', '1');
    s.removeItem(PREFIX + 'probe');
    return s;
  } catch {
    return null;
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createStore(storage, { now = () => new Date().toISOString(), today = () => localDate() } = {}) {
  // 持久化失败（无存储 / 写入抛错）的键保留在内存里，本次会话内读写仍然一致
  const memory = new Map();

  function read(key, isValid, fallback) {
    try {
      const raw = memory.has(key) ? memory.get(key) : storage?.getItem(PREFIX + key);
      if (raw == null) return fallback;
      const value = JSON.parse(raw);
      return isValid(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    const raw = JSON.stringify(value);
    try {
      if (!storage) throw new Error('no storage');
      storage.setItem(PREFIX + key, raw);
      memory.delete(key);
    } catch {
      memory.set(key, raw); // 存不了就只记在内存里：页面功能不受影响，只是不保存记录
    }
  }

  const readProgress = () => read('progress', isPlainObject, {});
  const readWords = () => read('words', Array.isArray, []);
  function getPrefs() {
    // 旧版只有「显示中文」开关 showZh：开着的换成中英文
    const { showZh, ...saved } = read('prefs', isPlainObject, {});
    const prefs = { ...DEFAULT_PREFS, ...(showZh === true ? { lang: 'both' } : {}), ...saved };
    if (!LANGS.includes(prefs.lang)) prefs.lang = DEFAULT_PREFS.lang;
    return prefs;
  }

  function updateLesson(id, fn) {
    const all = readProgress();
    const rec = fn({ done: false, ...(all[id] ?? {}) });
    all[id] = rec;
    write('progress', all);
    return rec;
  }

  return {
    allProgress: readProgress,
    getLesson: (id) => readProgress()[id] ?? null,

    saveAnswer(id, qIndex, choice, answerKey) {
      return updateLesson(id, (rec) => {
        const answers = Array.from({ length: answerKey.length }, (_, i) => rec.answers?.[i] ?? null);
        if (answers[qIndex] !== null) return { ...rec, answers }; // 已答过，不能改
        answers[qIndex] = choice;
        const next = { ...rec, answers };
        if (answers.every((a) => a !== null)) {
          next.score = answers.filter((a, i) => a === answerKey[i]).length;
          next.total = answerKey.length;
          next.done = true;
          next.doneAt = now();
        }
        return next;
      });
    },




    getPrefs,
    setPrefs(patch) {
      const prefs = { ...getPrefs(), ...patch };
      write('prefs', prefs);
      return prefs;
    },

    // 单词测试：某一课里已经答对的词 { 词: true }
    getKnown: (lessonId) => read('drill', isPlainObject, {})[lessonId] ?? {},
    setKnown(lessonId, word, known) {
      const all = read('drill', isPlainObject, {});
      const rec = { ...(all[lessonId] ?? {}) };
      if (known) rec[word] = true;
      else delete rec[word];
      all[lessonId] = rec;
      write('drill', all);
    },

    // 标为 easy 的词：按词记，不分课程和大小写，以后的列表和测试都不再出现
    isEasy: (word) => read('easy', Array.isArray, []).some((w) => w.word.toLowerCase() === word.toLowerCase()),
    getEasy: () => read('easy', Array.isArray, []).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    setEasy({ word, meaning }, easy) {
      const list = read('easy', Array.isArray, []).filter((w) => w.word.toLowerCase() !== word.toLowerCase());
      if (easy) list.push({ word, meaning, at: now() });
      write('easy', list);
    },

    getWords: readWords,
    isSaved: (word, lessonId) => readWords().some((w) => w.word === word && w.lessonId === lessonId),
    toggleWord(entry, lessonId) {
      const words = readWords();
      const i = words.findIndex((w) => w.word === entry.word && w.lessonId === lessonId);
      if (i >= 0) {
        words.splice(i, 1);
        write('words', words);
        return false;
      }
      words.push({ word: entry.word, lessonId, savedAt: now(), entry, box: 0, due: today() });
      write('words', words);
      return true;
    },
    dueWords: () => readWords().filter((w) => isDue(w, today())),
    reviewWord(word, lessonId, known) {
      const words = readWords();
      const w = words.find((x) => x.word === word && x.lessonId === lessonId);
      if (!w) return null;
      Object.assign(w, nextReview(w, known, today()));
      write('words', words);
      return w;
    },
  };
}
