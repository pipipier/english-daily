import { el } from './dom.js';

// 中英对照 PDF：先放整篇英文（重点词加粗），再逐句给出翻译和短语详解，按段分组、句子用圈号连续编号

export function circled(n) {
  if (n >= 1 && n <= 20) return String.fromCodePoint(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCodePoint(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCodePoint(0x32b1 + n - 36);
  return `(${n})`;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 词的常见变形：stimulate → stimulates/stimulated/stimulating，study → studies/studied
function formsPattern(word) {
  const w = word.toLowerCase();
  if (w.includes(' ')) return escapeRe(w);
  if (/[^aeiou]y$/.test(w)) return `${escapeRe(w.slice(0, -1))}(?:y|ies|ied|ying)`;
  if (w.endsWith('e')) return `${escapeRe(w.slice(0, -1))}(?:e|es|ed|ing)`;
  return `${escapeRe(w)}(?:s|es|ed|ing)?`;
}

// 把句子切成片段，生词表里的词第一次出现时标 bold；seen 记录整篇已标过的词
export function markVocab(text, words, seen) {
  const segs = [];
  let rest = text;
  for (;;) {
    let best = null;
    for (const word of words) {
      if (seen.has(word)) continue;
      const m = new RegExp(`\\b${formsPattern(word)}\\b`, 'i').exec(rest);
      if (m && (!best || m.index < best.m.index)) best = { word, m };
    }
    if (!best) break;
    const { word, m } = best;
    if (m.index > 0) segs.push({ text: rest.slice(0, m.index) });
    segs.push({ text: m[0], bold: true });
    seen.add(word);
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) segs.push({ text: rest });
  return segs;
}

const render = (segs) => segs.map((s) => (s.bold ? el('b', {}, s.text) : s.text));

export function buildPrintDoc(a) {
  const words = (a.vocabulary ?? []).map((v) => v.word).filter(Boolean);
  const seen = new Set();
  const english = a.paragraphs.map((p) =>
    el('p', {}, p.speaker ? `${p.speaker}: ` : null, render(markVocab(p.sentences.map((s) => s.en).join(' '), words, seen))));

  let n = 0;
  const detail = a.paragraphs.map((p, pi) => [
    el('h3', {}, p.speaker ?? `第 ${pi + 1} 段`),
    p.sentences.map((s) => {
      n += 1;
      return el('div', { class: 'pd-sent' },
        el('p', { class: 'pd-en' }, `${circled(n)} ${s.en}`),
        s.zh ? el('p', { class: 'pd-zh' }, s.zh) : null,
        s.phrases?.length ? el('ul', {}, s.phrases.map((ph) => el('li', {},
          el('b', {}, ph.text), '：', ph.meaning ?? '', ph.note ? `；${ph.note}` : ''))) : null);
    }),
  ]);

  return el('article', { id: 'print-doc' },
    el('p', { class: 'pd-kicker' }, `${a.level} 阅读练习 · ${a.date}`),
    el('h1', {}, a.title.en),
    english,
    el('hr'),
    el('h2', {}, '逐句翻译与短语详解'),
    detail,
    a.ai_notice ? el('p', { class: 'pd-notice' }, a.ai_notice) : null);
}
