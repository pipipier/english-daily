// 学习记录：全部存在浏览器 localStorage，键名前缀 ed:
// 存储不可用或数据损坏时返回默认值，写入失败静默忽略。
import { localDate, nextReview, isDue, streak } from './study.js';

const PREFIX = 'ed:';
const DEFAULT_PREFS = { showZh: false, rate: 1, blind: false, loop: false };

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
  const getPrefs = () => ({ ...DEFAULT_PREFS, ...read('prefs', isPlainObject, {}) });
  const readDays = () => read('days', Array.isArray, []);
  const readMistakes = () => read('mistakes', Array.isArray, []);

  function markStudied() {
    const days = readDays();
    const d = today();
    if (!days.includes(d)) write('days', [...days, d].slice(-400));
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
          markStudied();
        }
        return next;
      });
    },

    setDone(id, done) {
      if (done) markStudied();
      return updateLesson(id, (rec) => ({ ...rec, done, doneAt: done ? now() : null }));
    },

    // 学习日：本地记录 + 旧版完成记录里的日期
    studyDays() {
      const fromLessons = Object.values(readProgress()).filter((r) => r?.done && r.doneAt).map((r) => localDate(r.doneAt));
      return [...new Set([...readDays(), ...fromLessons])].sort();
    },
    getStreak() { return streak(this.studyDays(), today()); },

    getMistakes: readMistakes,
    addMistake(lessonId, qIndex, q, chosen) {
      const list = readMistakes().filter((m) => !(m.lessonId === lessonId && m.qIndex === qIndex));
      list.push({ lessonId, qIndex, question: q.question, options: q.options, answer: q.answer, explanation: q.explanation, chosen, at: now() });
      write('mistakes', list);
    },
    resolveMistake(lessonId, qIndex) {
      write('mistakes', readMistakes().filter((m) => !(m.lessonId === lessonId && m.qIndex === qIndex)));
    },

    getPrefs,
    setPrefs(patch) {
      const prefs = { ...getPrefs(), ...patch };
      write('prefs', prefs);
      return prefs;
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
      markStudied();
      return w;
    },
  };
}
