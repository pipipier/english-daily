import { lessonUrl } from './data.js';
import { el, setContent } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { vocabCard } from './vocab.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');

function render() {
  const words = [...store.getWords()].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  if (!words.length) {
    setContent(app, el('p', { class: 'muted center' }, '还没有收藏的生词。在课程的词汇卡片上点 ★ 收藏。'));
    return;
  }
  setContent(app,
    el('p', { class: 'muted small' }, `共 ${words.length} 个`),
    el('div', { class: 'vocab' }, words.map((w) => {
      const entry = w.entry ?? { word: w.word };
      return vocabCard(entry, {
        saved: true,
        onToggle: () => {
          store.toggleWord(entry, w.lessonId);
          render();
          return false;
        },
        footer: el('p', { class: 'small' }, el('a', { href: lessonUrl(w.lessonId) }, `来自 ${w.lessonId} 的课程`)),
      });
    })));
}

window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
render();
