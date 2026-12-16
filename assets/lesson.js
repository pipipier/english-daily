import { loadLesson, isValidId, HttpError } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { segmentSentence } from './text.js';
import { setupPlayback } from './playbar.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const id = new URLSearchParams(location.search).get('id');
let playSentence = null; // Task 5：由播放器提供
let doneBtn = null;

function notFound() {
  setContent(app,
    el('p', { class: 'center' }, '找不到这一课。'),
    el('p', { class: 'center' }, el('a', { href: './' }, '返回首页')));
}

async function init() {
  if (!isValidId(id)) return notFound();
  showLoading(app);
  let article;
  try {
    article = await loadLesson(id);
  } catch (err) {
    console.error(err);
    if (err instanceof HttpError && err.status === 404) return notFound();
    return showError(app, '加载失败，点击重试', init);
  }
  try {
    document.title = `${article.title.en} · English Daily`;
    const articleEl = renderArticle(article);
    setContent(app, renderHeader(article), renderPracticeBar(), articleEl, renderDone());
    setupZh();
    setupSheet();
    const player = setupPlayback({ article, id, store, articleEl });
    if (player) playSentence = (sid) => player.playSentence(sid);
    setupPractice(player);
    setupExport();
  } catch (err) {
    console.error(err);
    showError(app, '加载失败，点击重试', init);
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

// 练听力：盲听（藏起英文）、单句循环（跟读）
function renderPracticeBar() {
  return el('div', { class: 'practice' },
    el('button', { type: 'button', class: 'chip', id: 'btn-blind', 'aria-pressed': 'false' }, '盲听'),
    el('button', { type: 'button', class: 'chip', id: 'btn-loop', 'aria-pressed': 'false' }, '单句循环'),
    el('span', { class: 'hint', id: 'practice-hint' }, '点句子播放这一句'));
}

function setupPractice(player) {
  const blindBtn = document.getElementById('btn-blind');
  const loopBtn = document.getElementById('btn-loop');
  const hint = document.getElementById('practice-hint');
  const apply = () => {
    const { blind, loop } = store.getPrefs();
    document.body.classList.toggle('blind', blind);
    if (!blind) document.querySelectorAll('.sent.revealed').forEach((n) => n.classList.remove('revealed'));
    blindBtn.setAttribute('aria-pressed', String(blind));
    loopBtn.setAttribute('aria-pressed', String(loop));
    player?.setLoop(loop);
    hint.textContent = blind ? '先听，长按句子看原文'
      : loop ? '点一句会一直重复，暂停即停' : '点句子播放这一句';
  };
  blindBtn.addEventListener('click', () => { store.setPrefs({ blind: !store.getPrefs().blind }); apply(); });
  if (player) loopBtn.addEventListener('click', () => { store.setPrefs({ loop: !store.getPrefs().loop }); apply(); });
  else loopBtn.hidden = true;
  apply();
}

function renderSentence(s) {
  const en = el('span', { class: 'en' }, segmentSentence(s.en, s.phrases).map((seg) =>
    seg.phrase === null ? seg.text : el('span', { class: 'phrase', 'data-phrase': seg.phrase }, seg.text)));
  // 中文和本句重点词句一起显示/隐藏
  const phrases = s.phrases?.length
    ? el('ul', { class: 'zh-phrases' }, s.phrases.map((p, i) => el('li', { class: 'zh-phrase', 'data-phrase': i },
      el('b', {}, p.text), p.pos ? ` ${p.pos} ` : ' ', p.meaning ?? '')))
    : null;
  const zh = s.zh || phrases ? el('div', { class: 'zh' }, s.zh ? el('div', {}, s.zh) : null, phrases) : null;
  return el('div', { class: s.audio ? 'sent' : 'sent no-audio', 'data-id': s.id }, en, zh);
}

function renderArticle(a) {
  const wrap = el('section', { class: 'article' },
    a.paragraphs.map((p) => el('div', { class: 'para' }, p.sentences.map(renderSentence))));
  const byId = new Map(a.paragraphs.flatMap((p) => p.sentences).map((s) => [s.id, s]));

  // 长按（≥500ms）：只显示/隐藏这一句的中文；长按后的那次 click 被忽略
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
      else sentEl.classList.toggle('zh-one');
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
    if (!sentEl.classList.contains('no-audio')) playSentence?.(sentEl.dataset.id);
  });
  return wrap;
}

function setupZh() {
  const btn = document.getElementById('btn-zh');
  const apply = (on) => {
    document.body.classList.toggle('zh-on', on);
    btn.setAttribute('aria-pressed', String(on));
  };
  apply(store.getPrefs().showZh);
  btn.addEventListener('click', () => apply(store.setPrefs({ showZh: !store.getPrefs().showZh }).showZh));
  document.getElementById('playbar').hidden = false;
}

// 导出 PDF：用浏览器的打印功能，选「存储为 PDF」；打印样式见 style.css 的 @media print
function setupExport() {
  const btn = document.getElementById('btn-export');
  const exportAs = (mode) => {
    closeSheet();
    document.body.classList.add(`print-${mode}`);
    // 等底部卡片收起后再打开打印窗口
    setTimeout(() => window.print(), 50);
  };
  window.addEventListener('afterprint', () => document.body.classList.remove('print-en', 'print-zh'));
  btn.addEventListener('click', () => {
    setContent(document.getElementById('sheet-body'),
      el('div', { class: 'term' }, '导出 PDF'),
      el('p', { class: 'muted small' }, '在打印窗口里选「存储为 PDF」。手机上：分享 → 打印 → 再分享保存。'),
      el('div', { class: 'export-options' },
        el('button', { type: 'button', class: 'btn secondary', onclick: () => exportAs('en') }, '只要英文'),
        el('button', { type: 'button', class: 'btn', onclick: () => exportAs('zh') }, '英文 + 中文和重点词句')));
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
  save.addEventListener('click', () => paint(store.toggleWord(entry, id)));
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

function renderDone() {
  doneBtn = el('button', { type: 'button', class: 'btn' });
  doneBtn.addEventListener('click', () => {
    store.setDone(id, !store.getLesson(id)?.done);
    refreshDone();
  });
  refreshDone();
  return doneBtn;
}

function refreshDone() {
  if (!doneBtn) return;
  const done = Boolean(store.getLesson(id)?.done);
  doneBtn.textContent = done ? '已完成（点击撤销）' : '标记完成';
  doneBtn.classList.toggle('secondary', done);
}

init();
