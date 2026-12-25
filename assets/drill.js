// 当天单词、短语的整理和出题（纯函数，不碰页面）

// 单词 = 生词表；短语 = 生词表里的短语 + 各句标出的短语。同一个词只留第一次出现的
export function collectWords(article) {
  const seen = new Set();
  const words = [];
  const phrases = [];
  const add = (item) => {
    const key = item.word?.toLowerCase();
    if (!key || !item.meaning || seen.has(key)) return;
    seen.add(key);
    (item.pos === 'phr.' ? phrases : words).push(item);
  };
  (article.vocabulary ?? []).forEach(add);
  for (const s of (article.paragraphs ?? []).flatMap((p) => p.sentences)) {
    for (const p of s.phrases ?? []) {
      if (p.pos === 'phr.') add({ word: p.text, pos: p.pos, meaning: p.meaning, note: p.note, example: s.en });
    }
  }
  return { words, phrases };
}

const senses = (meaning) => meaning.replace(/[（(][^）)]*[）)]/g, '').split(/[，,；;、/]/).map((x) => x.trim()).filter(Boolean);

// 两个词有共同义项时，不能互相当干扰项，否则会有两个对的答案
export function sameMeaning(a, b) {
  const set = new Set(senses(a));
  return a === b || senses(b).some((x) => set.has(x));
}

export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 一轮的题：先出还没掌握的；全掌握了就从头再来
export function pickRound(items, known, size, rand) {
  const fresh = items.filter((i) => !known[i.word]);
  return shuffle(fresh.length ? fresh : items, rand).slice(0, size);
}

// 四选一。toZh：看英文选中文；否则看中文选英文。干扰项优先用同类（单词配单词、短语配短语）
export function makeQuestion(item, pool, { toZh, rand } = {}) {
  const isPhrase = (x) => x.pos === 'phr.';
  const others = shuffle(pool.filter((x) => x !== item && !sameMeaning(x.meaning, item.meaning)), rand)
    .sort((a, b) => (isPhrase(b) === isPhrase(item)) - (isPhrase(a) === isPhrase(item)));
  const wrong = [];
  for (const x of others) {
    if (wrong.length === 3) break;
    if (!wrong.some((w) => w.meaning === x.meaning)) wrong.push(x);
  }
  const label = (x) => (toZh ? x.meaning : x.word);
  return {
    item,
    toZh,
    prompt: toZh ? item.word : item.meaning,
    options: shuffle([item, ...wrong], rand).map((x) => ({ item: x, label: label(x), correct: x === item })),
  };
}
