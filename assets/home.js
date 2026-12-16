import { loadIndex, lessonUrl } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { formatTime } from './timeline.js';
import { addDays } from './study.js';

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

// 学习打卡：连续天数 + 最近 7 天，以及今天要复习的词和错题
function studyStrip() {
  const days = new Set(store.studyDays());
  const today = localToday();
  const n = store.getStreak();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const due = store.dueWords().length;
  const mistakes = store.getMistakes().length;
  return el('section', { class: 'strip' },
    el('div', { class: 'streak' },
      el('div', {},
        el('div', { class: 'streak-n' }, n ? `连续学习 ${n} 天` : '今天开始打卡'),
        el('div', { class: 'small muted' }, days.has(today) ? '今天已经学过了' : '学完一课或复习生词就算打卡')),
      el('ol', { class: 'week', 'aria-label': '最近 7 天' }, week.map((d) =>
        el('li', { class: days.has(d) ? 'on' : null, title: d }, ['日', '一', '二', '三', '四', '五', '六'][new Date(`${d}T12:00:00`).getDay()])))),
    due || mistakes ? el('div', { class: 'todo' },
      due ? el('a', { class: 'todo-item', href: 'wordbook.html#review' }, `复习 ${due} 个生词`) : null,
      mistakes ? el('a', { class: 'todo-item', href: 'wordbook.html#mistakes' }, `${mistakes} 道错题`) : null) : null);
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
    studyStrip(),
    rest.length ? el('h2', {}, '往期') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map((l) => listItem(l, progress[l.id]))) : null);
}

// 从课程页返回时（浏览器往返缓存）刷新 ✓ 和生词数
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
render();
