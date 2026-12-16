// 学习记录：全部存在浏览器 localStorage，键名前缀 ed:
// 存储不可用或数据损坏时返回默认值，写入失败静默忽略。
const PREFIX = 'ed:';
const DEFAULT_PREFS = { showZh: false, rate: 1 };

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

export function createStore(storage, { now = () => new Date().toISOString() } = {}) {
  function read(key, isValid, fallback) {
    try {
      const raw = storage?.getItem(PREFIX + key);
      if (raw == null) return fallback;
      const value = JSON.parse(raw);
      return isValid(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      storage?.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // 存不了就算了：页面功能不受影响
    }
  }

  const readProgress = () => read('progress', isPlainObject, {});
  const readWords = () => read('words', Array.isArray, []);
  const getPrefs = () => ({ ...DEFAULT_PREFS, ...read('prefs', isPlainObject, {}) });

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

    setDone(id, done) {
      return updateLesson(id, (rec) => ({ ...rec, done, doneAt: done ? now() : null }));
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
      words.push({ word: entry.word, lessonId, savedAt: now(), entry });
      write('words', words);
      return true;
    },
  };
}
