import { loadIndex, loadLesson, lessonUrl, CATEGORIES, categoryOf, inCategory } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { formatTime } from './timeline.js';
import { createWordPanel } from './wordpanel.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const wordPanel = createWordPanel({ store });
const localToday = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD（本地时区）

function metaRow(l) {
  return el('div', { class: 'meta' },
    el('span', { class: 'level' }, l.level),
    el('span', {}, l.topic),
    el('span', {}, l.duration ? formatTime(l.duration) : `约 ${l.reading_minutes} 分钟`));
}

function latestCard(l) {
  const news = categoryOf(l) === 'news';
  const cta = news ? (l.date === localToday() ? '读今天的新闻' : '读最新一篇') : '开始阅读';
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
  const cat = currentCat();
  const lessons = inCategory(index.lessons ?? [], cat);
  if (!lessons.length) {
    wordPanel.hide();
    setContent(app, catTabs(cat), el('p', { class: 'muted center empty' }, cat === 'news' ? '还没有新闻' : '还没有文章'), reviewLink());
    return;
  }
  const [latest, ...rest] = lessons;
  setContent(app,
    catTabs(cat),
    latestCard(latest),
    reviewLink(),
    rest.length ? el('h2', {}, cat === 'news' ? '往期' : '更多文章') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map(listItem)) : null);
  showWords(latest.id);
}

// 右侧放最新一篇的生词；加载失败就不显示，不影响首页
async function showWords(id) {
  try {
    const article = await loadLesson(id);
    if (document.querySelector('.hero')?.getAttribute('href') === lessonUrl(id)) wordPanel.show(article);
  } catch (err) {
    console.error(err);
    wordPanel.hide();
  }
}

// 顶部分类：每日新闻 / 其它文章，记在网址 # 里，返回和刷新都留在同一栏
const currentCat = () => (location.hash === '#article' ? 'article' : 'news');

function catTabs(cat) {
  return el('nav', { class: 'cat-tabs', 'aria-label': '分类' },
    Object.entries(CATEGORIES).map(([key, label]) => el('a', {
      href: key === 'article' ? '#article' : './',
      class: 'cat-tab',
      'aria-current': key === cat ? 'page' : null,
      onclick: (e) => {
        e.preventDefault();
        history.replaceState(null, '', key === 'article' ? '#article' : location.pathname + location.search);
        render();
      },
    }, label)));
}

// 从课程页返回时（浏览器往返缓存）刷新生词数
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
window.addEventListener('hashchange', render);
render();
