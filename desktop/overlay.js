// 悬浮字幕：显示当前句，英文按朗读进度逐词变色
const enEl = document.getElementById('en');
const zhEl = document.getElementById('zh');
const phrasesEl = document.getElementById('phrases');
const panel = document.getElementById('panel');

const IDLE_TEXT = 'English Daily · 打开一课，点句子开始';
const LANGS = ['both', 'enph', 'en', 'zh'];
const FONTS = {
  system: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  serif: '"Charter", "Iowan Old Style", "Georgia", "Songti SC", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Yuanti SC", -apple-system, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, "PingFang SC", monospace',
};

let state = null;
let receivedAt = 0;
let shownKey = null;
let words = []; // [{ el, at }]，at = 这个词开始的位置占全句字符数的比例
let karaoke = true;
let raf = 0;

// 课程里标的是词的原形（charge），句子里常是变形（charged）：把虚线补到整个单词
const WORD_HEAD = /^[\p{L}\p{N}'’-]+/u;
const WORD_TAIL = /[\p{L}\p{N}'’-]+$/u;

function wholeWords(segments) {
  const out = segments.map((s) => ({ ...s }));
  out.forEach((seg, i) => {
    if (!seg.phrase) return;
    const prev = out[i - 1];
    const next = out[i + 1];
    const tail = prev && !prev.phrase ? prev.text.match(WORD_TAIL)?.[0] : null;
    if (tail) {
      prev.text = prev.text.slice(0, -tail.length);
      seg.text = tail + seg.text;
    }
    const head = next && !next.phrase ? next.text.match(WORD_HEAD)?.[0] : null;
    if (head) {
      next.text = next.text.slice(head.length);
      seg.text += head;
    }
  });
  return out;
}

// segments: [{ text, phrase }]；短语整段包在 .ph 里，虚线才能连着画过空格
function renderSentence(rawSegments) {
  const segments = wholeWords(rawSegments);
  enEl.replaceChildren();
  words = [];
  const total = segments.reduce((n, s) => n + s.text.length, 0) || 1;
  let pos = 0;
  for (const seg of segments) {
    let box = enEl;
    if (seg.phrase) {
      box = document.createElement('span');
      box.className = 'ph';
      enEl.append(box);
    }
    for (const part of seg.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) box.append(' ');
      else {
        const el = document.createElement('span');
        el.className = 'w';
        el.textContent = part;
        box.append(el);
        words.push({ el, at: pos / total });
      }
      pos += part.length;
    }
  }
}

function renderPhrases(phrases) {
  phrasesEl.replaceChildren(...phrases.map((p) => {
    const item = document.createElement('span');
    const term = document.createElement('b');
    term.textContent = p.text;
    item.append(term, p.meaning);
    return item;
  }));
}

// 两次状态之间自己按语速往前推，变色才连贯
function progress() {
  if (!karaoke || !state?.sid) return 0;
  if (state.start === null || state.end === null || state.end <= state.start) return 1;
  const elapsed = state.playing ? ((performance.now() - receivedAt) / 1000) * state.rate : 0;
  return Math.min(1, Math.max(0, (state.time + elapsed - state.start) / (state.end - state.start)));
}

function paint() {
  const p = progress();
  for (const w of words) w.el.classList.toggle('read', w.at < p);
}

function tick() {
  paint();
  raf = state?.playing && karaoke ? requestAnimationFrame(tick) : 0;
}

function fitHeight() {
  window.overlay.setHeight(panel.getBoundingClientRect().height);
}

window.overlay.onState((next) => {
  state = next;
  receivedAt = performance.now();
  const key = state?.sid ? `${state.lessonId}/${state.sid}` : `idle/${state?.title ?? ''}`;
  if (key !== shownKey) {
    shownKey = key;
    const idle = !state?.sid;
    enEl.classList.toggle('idle', idle);
    renderSentence(idle ? [{ text: state?.title || IDLE_TEXT, phrase: false }]
      : state.segments?.length ? state.segments : [{ text: state.en, phrase: false }]);
    zhEl.textContent = idle ? '' : state.zh;
    renderPhrases(idle ? [] : state.phrases ?? []);
    fitHeight();
  }
  cancelAnimationFrame(raf);
  tick();
});

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

window.overlay.onConfig((c) => {
  const css = document.documentElement.style;
  css.setProperty('--size', `${c.fontSize}px`);
  css.setProperty('--weight', c.bold ? '600' : '400');
  css.setProperty('--font', FONTS[c.font] ?? FONTS.system);
  css.setProperty('--text', c.textColor);
  css.setProperty('--read', c.readColor);
  css.setProperty('--zh', c.zhColor);
  css.setProperty('--bg', rgba(c.bgColor, c.bgOpacity));
  css.setProperty('--align', c.align);
  css.setProperty('--justify', { left: 'flex-start', center: 'center', right: 'flex-end' }[c.align]);
  for (const l of LANGS) document.body.classList.toggle(`lang-${l}`, l === c.lang);
  document.body.classList.toggle('outline', c.outline);
  karaoke = c.karaoke;
  cancelAnimationFrame(raf);
  tick();
  fitHeight();
});

new ResizeObserver(fitHeight).observe(panel); // 拖窄以后文字折行，高度跟着变
renderSentence([{ text: IDLE_TEXT, phrase: false }]);
enEl.classList.add('idle');
window.overlay.ready();
