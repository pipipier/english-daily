import { loadLesson, loadIndex, isValidId, lessonUrl, HttpError, categoryOf, inCategory, neighborsOf, homeUrl } from './data.js';
import { el, setContent, showError, showLoading, icon } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { segmentSentence } from './text.js';
import { createPlayback } from './playbar.js';
import { buildPrintDoc } from './printdoc.js';
import { createWordPanel } from './wordpanel.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
let id = new URLSearchParams(location.search).get('id');
let hasAudio = false;
let currentArticle = null;
let neighbors = { prev: null, next: null }; // 同一分类里的上一篇、下一篇
const wordPanel = createWordPanel({ store });
const playback = createPlayback({ store, onEnded: playNextInList });

function notFound() {
  wordPanel.hide();
  setContent(app,
    el('p', { class: 'center' }, '找不到这一课。'),
    el('p', { class: 'center' }, el('a', { href: './' }, '返回首页')));
}

// 显示某一课；autoplay：换课后接着放（列表循环，或换课时正在播放）
async function show(nextId, { autoplay = false } = {}) {
  id = nextId;
  setNeighbors({ prev: null, next: null });
  if (!isValidId(id)) return notFound();
  showLoading(app);
  let article;
  try {
    article = await loadLesson(nextId);
    if (id !== nextId) return; // 加载期间又换了一课
  } catch (err) {
    console.error(err);
    if (id !== nextId) return;
    if (err instanceof HttpError && err.status === 404) return notFound();
    return showError(app, '加载失败，点击重试', () => show(id, { autoplay }));
  }
  try {
    document.title = `${article.title.en} · English Daily`;
    const articleEl = renderArticle(article);
    setContent(app, renderHeader(article), renderPracticeBar(), articleEl, renderSources(article), el('nav', { class: 'siblings', id: 'siblings', 'aria-label': '上一篇和下一篇' }));
    currentArticle = article;
    document.getElementById('back-link').href = homeUrl(categoryOf(article));
    hasAudio = playback.load(article, id, articleEl);
    applyPractice();
    wordPanel.show(article);
    findNeighbors(article, nextId);
    if (autoplay && hasAudio) playback.player.playAll();
  } catch (err) {
    console.error(err);
    showError(app, '加载失败，点击重试', () => show(id, { autoplay }));
  }
}

// 列表循环：这一课放完，换成列表里的下一课（最后一课之后回到第一课）
async function playNextInList() {
  if (store.getPrefs().repeat !== 'list') return;
  try {
    // 只在同一分类、有音频的文章之间接着放
    const cat = categoryOf(currentArticle);
    const lessons = (await loadIndex()).lessons?.filter((l) => l.duration && categoryOf(l) === cat) ?? [];
    if (!lessons.length) return;
    const i = lessons.findIndex((l) => l.id === id);
    const next = lessons[(i + 1) % lessons.length].id;
    await goTo(next, { autoplay: true });
  } catch (err) {
    console.error(err);
  }
}

// 在本页换成另一课；不留历史记录，返回时直接回列表
function goTo(nextId, options) {
  closeSheet();
  history.replaceState(null, '', lessonUrl(nextId));
  window.scrollTo(0, 0);
  return show(nextId, options);
}

// 上一篇 / 下一篇：顺序和首页列表一致，只在同一分类里换；正在播放的话，换过去接着放
function goToNeighbor(which) {
  const target = neighbors[which];
  if (target) goTo(target.id, { autoplay: !playback.player.paused });
}

async function findNeighbors(article, forId) {
  try {
    const lessons = inCategory((await loadIndex()).lessons ?? [], categoryOf(article));
    if (id === forId) setNeighbors(neighborsOf(lessons, forId));
  } catch (err) {
    console.error(err); // 读不到列表：按钮保持不可用，不影响读这一课
  }
}

const NEIGHBOR_LABEL = { prev: '上一篇', next: '下一篇' };

function setNeighbors(found) {
  neighbors = found;
  const links = [];
  for (const [which, label] of Object.entries(NEIGHBOR_LABEL)) {
    const lesson = found[which];
    const btn = document.getElementById(`btn-${which}-lesson`);
    btn.disabled = !lesson;
    btn.title = lesson ? `${label}：${lesson.title.en}` : label;
    if (lesson) {
      links.push(el('a', {
        class: which,
        href: lessonUrl(lesson.id),
        onclick: (e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // 照常在新标签页打开
          e.preventDefault();
          goToNeighbor(which);
        },
      }, el('span', { class: 'muted small' }, label), el('span', { class: 'title' }, lesson.title.en)));
    }
  }
  document.getElementById('siblings')?.replaceChildren(...links);
}

function setupNeighbors() {
  for (const which of Object.keys(NEIGHBOR_LABEL)) {
    document.getElementById(`btn-${which}-lesson`).addEventListener('click', () => goToNeighbor(which));
  }
}

function renderHeader(a) {
  return el('header', { class: 'lesson-head' },
    el('h1', {}, a.title.en),
    el('div', { class: 'meta' },
      el('span', { class: 'level' }, a.level),
      el('span', {}, a.topic),
      el('span', {}, `${a.word_count} 词`),
      el('span', {}, `约 ${a.reading_minutes} 分钟`),
      el('span', {}, a.date)),
    a.ai_notice ? el('p', { class: 'ai-notice' }, a.ai_notice) : null);
}

// 新闻类课程附上原始报道链接
function renderSources(a) {
  const list = (a.sources ?? []).filter((s) => /^https?:\/\//.test(s.url ?? ''));
  if (!list.length) return null;
  return el('section', { class: 'sources' },
    el('h2', {}, '新闻来源'),
    el('ul', {}, list.map((s) => el('li', {},
      el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title),
      s.date ? el('span', { class: 'muted small' }, ` · ${s.date}`) : null))));
}

// 练听力：盲听（藏起英文）；循环按钮点一下换一种：不循环 → 单句 → 单篇 → 列表
const REPEAT = {
  off: { icon: 'repeat-list', label: '循环：关' },
  sentence: { icon: 'loop-sentence', label: '单句循环', hint: '单句循环：点一句会一直重复' },
  one: { icon: 'repeat-one', label: '单篇循环', hint: '单篇循环：放完从头再放' },
  list: { icon: 'repeat-list', label: '列表循环', hint: '列表循环：放完接着放下一课' },
};
const REPEAT_ORDER = Object.keys(REPEAT);

const repeatMode = ({ loop, repeat }) => (loop ? 'sentence' : REPEAT[repeat] ? repeat : 'off');

// 有鼠标的设备一般也有键盘，顺便提示快捷键
const DEFAULT_HINT = matchMedia('(hover: hover)').matches
  ? '点句子播放；← 上一句，→ 下一句，空格重听' : '点句子播放这一句';

function renderPracticeBar() {
  return el('div', { class: 'practice' },
    el('button', { type: 'button', class: 'chip', id: 'btn-blind', 'aria-pressed': 'false', 'aria-label': '盲听', title: '盲听' }, icon('blind')),
    el('button', { type: 'button', class: 'chip', id: 'btn-repeat' }),
    el('span', { class: 'hint', id: 'practice-hint', role: 'status' }, DEFAULT_HINT));
}

const NO_AUDIO_HINT = {
  en: '长按句子看这一句的中文，点划线词看释义',
  both: '点划线词看释义',
  zh: '长按句子看这一句的英文',
};

function applyPractice() {
  const prefs = store.getPrefs();
  const blind = prefs.blind && hasAudio; // 没有音频就没有盲听
  const mode = repeatMode(prefs);
  document.body.classList.toggle('blind', blind);
  if (!blind) document.querySelectorAll('.sent.revealed').forEach((n) => n.classList.remove('revealed'));
  const blindBtn = document.getElementById('btn-blind');
  const repeatBtn = document.getElementById('btn-repeat');
  if (!blindBtn) return;
  blindBtn.setAttribute('aria-pressed', String(blind));
  repeatBtn.setAttribute('aria-pressed', String(mode !== 'off'));
  repeatBtn.setAttribute('aria-label', REPEAT[mode].label);
  repeatBtn.title = `${REPEAT[mode].label}（点一下切换）`;
  repeatBtn.replaceChildren(icon(REPEAT[mode].icon));
  blindBtn.hidden = !hasAudio;
  repeatBtn.hidden = !hasAudio;
  playback.player.setLoop(mode === 'sentence');
  playback.player.setRepeatOne(mode === 'one');
  // 按钮只有图标，所以提示里写出开着的功能叫什么
  const hints = [blind ? '盲听：先听，长按句子看原文' : null, REPEAT[mode].hint].filter(Boolean);
  document.getElementById('practice-hint').textContent = !hasAudio ? NO_AUDIO_HINT[prefs.lang]
    : hints.join('；') || DEFAULT_HINT;
}

// 练习按钮每次换课都会重建，所以在 #app 上统一监听
app.addEventListener('click', (e) => {
  const btn = e.target.closest('#btn-blind, #btn-repeat');
  if (!btn) return;
  const prefs = store.getPrefs();
  if (btn.id === 'btn-blind') store.setPrefs({ blind: !prefs.blind });
  else {
    const next = REPEAT_ORDER[(REPEAT_ORDER.indexOf(repeatMode(prefs)) + 1) % REPEAT_ORDER.length];
    store.setPrefs({ loop: next === 'sentence', repeat: next === 'sentence' ? 'off' : next });
    if (next === 'one' || next === 'list') playback.player.playThrough();
  }
  applyPractice();
});

function renderSentence(s) {
  const en = el('span', { class: 'en' }, segmentSentence(s.en, s.phrases).map((seg) =>
    seg.phrase === null ? seg.text : el('span', { class: 'phrase', 'data-phrase': seg.phrase }, seg.text)));
  // 中文和本句重点词句一起显示/隐藏
  const phrases = s.phrases?.length
    ? el('ul', { class: 'zh-phrases' }, s.phrases.map((p, i) => el('li', { class: 'zh-phrase', 'data-phrase': i },
      el('b', {}, p.text), p.pos ? ` ${p.pos} ` : ' ', p.meaning ?? '')))
    : null;
  const zh = s.zh || phrases ? el('div', { class: 'zh' }, s.zh ? el('span', { class: 'zh-text' }, s.zh) : null, phrases) : null;
  const cls = ['sent', s.audio ? null : 'no-audio', s.zh ? 'has-zh' : null].filter(Boolean).join(' ');
  return el('div', { class: cls, 'data-id': s.id }, en, zh);
}

function renderArticle(a) {
  const wrap = el('section', { class: 'article' },
    a.paragraphs.map((p) => el('div', { class: p.speaker ? 'para turn' : 'para' },
      p.speaker ? el('div', { class: 'speaker' }, p.speaker) : null, // 对话：每段是一个人说的话
      p.sentences.map(renderSentence))));
  const byId = new Map(a.paragraphs.flatMap((p) => p.sentences).map((s) => [s.id, s]));

  // 长按（≥500ms）：只显示/隐藏这一句的另一种语言；长按后的那次 click 被忽略
  let timer = null;
  let suppressClick = false;
  let startX = 0;
  let startY = 0;
  const cancelPress = () => { clearTimeout(timer); timer = null; };
  wrap.addEventListener('pointerdown', (e) => {
    const sentEl = e.target.closest('.sent');
    suppressClick = false;
    if (!sentEl) return;
    startX = e.clientX;
    startY = e.clientY;
    timer = setTimeout(() => {
      timer = null;
      suppressClick = true;
      if (document.body.classList.contains('blind') && !sentEl.classList.contains('revealed')) sentEl.classList.add('revealed');
      else sentEl.classList.toggle('peek');
    }, 500);
  });
  wrap.addEventListener('pointermove', (e) => {
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) cancelPress();
  });
  wrap.addEventListener('pointerup', cancelPress);
  wrap.addEventListener('pointercancel', cancelPress);
  wrap.addEventListener('contextmenu', (e) => { if (e.target.closest('.sent')) e.preventDefault(); });

  wrap.addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const sentEl = e.target.closest('.sent');
    if (!sentEl) return;
    const phraseEl = e.target.closest('.phrase, .zh-phrase');
    if (phraseEl) {
      const s = byId.get(sentEl.dataset.id);
      openSheet(s?.phrases?.[Number(phraseEl.dataset.phrase)], s);
      return;
    }
    if (hasAudio && !sentEl.classList.contains('no-audio')) playback.player.playSentence(sentEl.dataset.id);
  });
  return wrap;
}

// 正文显示什么语言：点一下换一种，英文 → 中英文 → 中文
const LANG = {
  en: { icon: 'lang-en', label: '显示：英文' },
  both: { icon: 'lang-both', label: '显示：中英文' },
  zh: { icon: 'lang-zh', label: '显示：中文' },
};
const LANG_ORDER = Object.keys(LANG);

function applyLang() {
  const { lang } = store.getPrefs();
  const btn = document.getElementById('btn-lang');
  for (const l of LANG_ORDER) document.body.classList.toggle(`lang-${l}`, l === lang);
  document.querySelectorAll('.sent.peek').forEach((n) => n.classList.remove('peek'));
  btn.setAttribute('aria-pressed', String(lang !== 'en'));
  btn.setAttribute('aria-label', LANG[lang].label);
  btn.title = `${LANG[lang].label}（点一下切换）`;
  btn.replaceChildren(icon(LANG[lang].icon));
}

function setupLang() {
  applyLang();
  document.getElementById('btn-lang').addEventListener('click', () => {
    const { lang } = store.getPrefs();
    store.setPrefs({ lang: LANG_ORDER[(LANG_ORDER.indexOf(lang) + 1) % LANG_ORDER.length] });
    applyLang();
    applyPractice();
  });
}

// 导出 PDF：用浏览器的打印功能，选「存储为 PDF」；打印样式见 style.css 的 @media print
function setupExport() {
  const btn = document.getElementById('btn-export');
  const exportAs = (mode) => {
    closeSheet();
    document.getElementById('print-doc')?.remove();
    // 中英对照用单独排好的版式（整篇英文 + 逐句翻译与短语详解）
    if (mode === 'zh' && currentArticle) document.body.append(buildPrintDoc(currentArticle));
    document.body.classList.add(`print-${mode}`);
    // 等底部卡片收起后再打开打印窗口
    setTimeout(() => window.print(), 50);
  };
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('print-en', 'print-zh');
    document.getElementById('print-doc')?.remove();
  });
  btn.addEventListener('click', () => {
    setContent(document.getElementById('sheet-body'),
      el('div', { class: 'term' }, '导出 PDF'),
      el('p', { class: 'muted small' }, '在打印窗口里选「存储为 PDF」。手机上：分享 → 打印 → 再分享保存。'),
      el('div', { class: 'export-options' },
        el('button', { type: 'button', class: 'btn secondary', onclick: () => exportAs('en') }, '只要英文'),
        el('button', { type: 'button', class: 'btn', onclick: () => exportAs('zh') }, '中英对照：全文 + 逐句翻译和短语详解')));
    sheet.hidden = false;
    backdrop.hidden = false;
  });
  btn.hidden = false;
}

const sheet = document.getElementById('sheet');
const backdrop = document.getElementById('sheet-backdrop');

function openSheet(p, sentence) {
  if (!p) return;
  // 短语也能收进生词本，例句用它所在的这句
  const entry = { word: p.text, pos: p.pos, meaning: p.meaning, example: sentence?.en };
  const save = el('button', { type: 'button', class: 'save' });
  const paint = (saved) => {
    save.textContent = saved ? '★ 已收进生词本' : '☆ 收进生词本';
    save.setAttribute('aria-pressed', String(saved));
  };
  paint(store.isSaved(entry.word, id));
  save.addEventListener('click', () => { paint(store.toggleWord(entry, id)); wordPanel.refresh(); });
  setContent(document.getElementById('sheet-body'),
    el('div', { class: 'term' }, p.text, ' ', el('span', { class: 'muted small' }, p.pos ?? '')),
    p.meaning ? el('p', {}, p.meaning) : null,
    p.note ? el('p', { class: 'muted small' }, p.note) : null,
    save);
  sheet.hidden = false;
  backdrop.hidden = false;
}

function closeSheet() {
  sheet.hidden = true;
  backdrop.hidden = true;
}

function setupSheet() {
  backdrop.addEventListener('click', closeSheet);
  document.getElementById('sheet-close').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
}

// 快捷键：← 上一句，→ 下一句，空格重放当前句；Shift+← 上一篇，Shift+→ 下一篇
const KEY_OFFSET = { ArrowLeft: -1, ArrowRight: 1, ' ': 0 };

function setupKeys() {
  // 鼠标点过的按钮不留焦点，否则接着按空格会再触发一次那个按钮
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('button');
    if (e.detail > 0 && btn && btn === document.activeElement) btn.blur();
  });
  document.addEventListener('keydown', (e) => {
    const offset = KEY_OFFSET[e.key];
    if (offset === undefined || e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!sheet.hidden || document.body.classList.contains('words-open')) return; // 开着卡片或生词栏
    if (e.shiftKey) {
      if (offset === 0) return;
      e.preventDefault();
      if (!e.repeat) goToNeighbor(offset < 0 ? 'prev' : 'next');
      return;
    }
    if (!hasAudio) return;
    if (e.key === ' ' && e.target.closest?.('button')) return; // 用 Tab 选中的按钮，空格照常是按下它
    e.preventDefault(); // 空格不滚动页面，方向键不拖进度条
    if (!e.repeat) playback.player.playNear(offset);
  });
}

// 只绑定一次的控件
setupLang();
setupSheet();
setupExport();
setupKeys();
setupNeighbors();
document.getElementById('playbar').hidden = false;
show(id);
