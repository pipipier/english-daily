import { loadIndex, lessonUrl } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { formatTime } from './timeline.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const localToday = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD（本地时区）

function metaRow(l) {
  return el('div', { class: 'meta' },
    el('span', { class: 'level' }, l.level),
    el('span', {}, l.topic),
    el('span', {}, l.duration ? formatTime(l.duration) : `约 ${l.reading_minutes} 分钟`));
}

function latestCard(l) {
  const cta = l.date === localToday() ? '读今天的新闻' : '读最新一篇';
  return el('a', { class: 'hero', href: lessonUrl(l.id) },
    el('h1', {}, l.title.en),
    l.summary_en ? el('p', { class: 'hero-summary' }, l.summary_en) : null,
    metaRow(l),
    el('span', { class: 'cta' }, cta));
}

function listItem(l) {
  const [, m, d] = l.date.split('-');
  return el('li', {}, el('a', { href: lessonUrl(l.id) },
    el('time', { class: 'date', datetime: l.date }, `${Number(m)}月${Number(d)}日`),
    el('div', {}, el('div', { class: 'title' }, l.title.en), metaRow(l))));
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
    setContent(app, el('p', { class: 'muted center' }, '还没有新闻'), reviewLink());
    return;
  }
  const [latest, ...rest] = lessons;
  setContent(app,
    latestCard(latest),
    reviewLink(),
    rest.length ? el('h2', {}, '往期') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map(listItem)) : null);
}

// 从课程页返回时（浏览器往返缓存）刷新生词数
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
render();
