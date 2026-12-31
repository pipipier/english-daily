// 本地课程的首页：顶部按课程类型分栏，只列有课的类型；系列课按课号排，单篇按日期排
import { loadIndex, loadLesson, lessonUrl, CATEGORIES, categoryOf, inCategory, homeUrl } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { formatTime } from './timeline.js';
import { createWordPanel } from './wordpanel.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const wordPanel = createWordPanel({ store });

const metaRow = (l) => el('div', { class: 'meta' },
  el('span', { class: 'level' }, l.level),
  el('span', {}, l.topic),
  el('span', {}, l.duration ? formatTime(l.duration) : `约 ${l.reading_minutes} 分钟`));

const firstCard = (l) => el('a', { class: 'hero', href: lessonUrl(l.id) },
  el('h1', {}, l.title.en),
  l.title.zh ? el('p', { class: 'hero-summary' }, l.title.zh) : null,
  metaRow(l),
  el('span', { class: 'cta' }, '开始学习'));

function listItem(l) {
  const [, m, d] = l.date.split('-');
  return el('li', {}, el('a', { href: lessonUrl(l.id) },
    el('span', { class: 'date' }, l.episode ? `第 ${l.episode} 课` : `${Number(m)}月${Number(d)}日`),
    el('div', {}, el('div', { class: 'title' }, l.title.en), metaRow(l))));
}

const typeTabs = (types, current) => el('nav', { class: 'cat-tabs', 'aria-label': '课程类型' },
  types.map((key) => el('a', {
    href: homeUrl(key),
    class: 'cat-tab',
    'aria-current': key === current ? 'page' : null,
    onclick: (e) => {
      e.preventDefault();
      history.replaceState(null, '', `#${key}`);
      render();
    },
  }, CATEGORIES[key])));

function reviewLink() {
  const due = store.dueWords().length;
  return due ? el('div', { class: 'todo' },
    el('a', { class: 'todo-item', href: 'wordbook.html#review' }, `复习 ${due} 个生词`)) : null;
}

async function render() {
  showLoading(app);
  let all;
  try {
    all = (await loadIndex()).lessons ?? [];
  } catch (err) {
    console.error(err);
    showError(app, '加载失败，点击重试', render);
    return;
  }
  const types = Object.keys(CATEGORIES).filter((key) => all.some((l) => categoryOf(l) === key));
  if (!types.length) {
    wordPanel.hide();
    setContent(app, el('p', { class: 'muted center empty' }, '还没有本地课程'), reviewLink());
    return;
  }
  const wanted = location.hash.slice(1);
  const current = types.includes(wanted) ? wanted : types[0];
  const [first, ...rest] = inCategory(all, current);
  setContent(app,
    typeTabs(types, current),
    firstCard(first),
    reviewLink(),
    rest.length ? el('h2', {}, '更多课程') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map(listItem)) : null);
  showWords(first.id);
}

// 右侧放第一课的生词；加载失败就不显示，不影响首页
async function showWords(id) {
  try {
    const article = await loadLesson(id);
    if (document.querySelector('.hero')?.getAttribute('href') === lessonUrl(id)) wordPanel.show(article);
  } catch (err) {
    console.error(err);
    wordPanel.hide();
  }
}

window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
window.addEventListener('hashchange', render);
render();
