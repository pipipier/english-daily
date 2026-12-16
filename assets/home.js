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

const meta = (l) => `${l.date} · ${l.topic} · ${l.level} · ${formatTime(l.duration)}`;

function latestCard(l, rec) {
  return el('a', { class: 'today', href: lessonUrl(l.id) },
    el('div', { class: 'label' }, l.date === localToday() ? '今天' : '最新'),
    el('div', { class: 'en' }, l.title.en),
    el('div', {}, l.title.zh),
    l.summary_zh ? el('p', { class: 'muted small' }, l.summary_zh) : null,
    el('div', { class: 'meta' }, meta(l), ' ', badge(rec)));
}

function listItem(l, rec) {
  return el('li', {}, el('a', { href: lessonUrl(l.id) },
    el('div', { class: 'en' }, l.title.en),
    el('div', { class: 'small' }, l.title.zh),
    el('div', { class: 'meta' }, meta(l), ' ', badge(rec))));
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
  document.getElementById('wordbook-link').textContent = `我的生词本（${store.getWords().length}）`;
  const lessons = index.lessons ?? [];
  if (!lessons.length) {
    setContent(app, el('p', { class: 'muted center' }, '还没有课程'));
    return;
  }
  const progress = store.allProgress();
  const [latest, ...rest] = lessons;
  setContent(app,
    latestCard(latest, progress[latest.id]),
    rest.length ? el('h2', {}, '往期') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map((l) => listItem(l, progress[l.id]))) : null);
}

// 从课程页返回时（浏览器往返缓存）刷新 ✓ 和生词数
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
render();
