import { loadIndex, lessonUrl } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { formatTime } from './timeline.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const localToday = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD（本地时区）

function badge(rec) {
  if (!rec?.done) return null;
  return el('span', { class: 'badge' }, rec.total ? `✓ ${rec.score}/${rec.total}` : '✓');
}

function metaRow(l, rec) {
  return el('div', { class: 'meta' },
    el('span', { class: 'level' }, l.level),
    el('span', {}, l.topic),
    el('span', {}, formatTime(l.duration)),
    badge(rec));
}

function latestCard(l, rec) {
  const cta = rec?.done ? '再学一遍' : l.date === localToday() ? '开始今天的课程' : '开始最新一课';
  return el('a', { class: 'hero', href: lessonUrl(l.id) },
    el('h1', {}, l.title.en),
    l.summary_en ? el('p', { class: 'hero-summary' }, l.summary_en) : null,
    metaRow(l, rec),
    el('span', { class: 'cta' }, cta));
}

function listItem(l, rec) {
  const [, m, d] = l.date.split('-');
  return el('li', {}, el('a', { href: lessonUrl(l.id) },
    el('time', { class: 'date', datetime: l.date }, `${Number(m)}月${Number(d)}日`),
    el('div', {}, el('div', { class: 'title' }, l.title.en), metaRow(l, rec))));
}

// 今天有到期的生词时，提醒去复习
function reviewLink() {
  const due = store.dueWords().length;
  return due ? el('div', { class: 'todo' },
    el('a', { class: 'todo-item', href: 'wordbook.html#review' }, `复习 ${due} 个生词`)) : null;
}

async function render() {
  showLoading(app);
  let index;
  try {
    index = await loadIndex();
  } catch (err) {
    console.error(err);
    showError(app, '加载失败，点击重试', render);
    return;
  }
  const lessons = index.lessons ?? [];
  if (!lessons.length) {
    setContent(app, el('p', { class: 'muted center' }, '还没有课程'));
    return;
  }
  const progress = store.allProgress();
  const [latest, ...rest] = lessons;
  setContent(app,
    latestCard(latest, progress[latest.id]),
    reviewLink(),
    rest.length ? el('h2', {}, '往期') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map((l) => listItem(l, progress[l.id]))) : null);
}

// 从课程页返回时（浏览器往返缓存）刷新 ✓ 和生词数
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
render();
