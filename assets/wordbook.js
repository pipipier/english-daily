import { lessonUrl } from './data.js';
import { el, setContent } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { vocabCard } from './vocab.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');

// 地址 #review 直接开始复习，#mistakes 打开错题
function route() {
  if (location.hash === '#review') return startReview();
  renderHub(location.hash === '#mistakes' ? 1 : 0);
}

function renderHub(tab) {
  const words = [...store.getWords()].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  const mistakes = store.getMistakes();
  const panels = [wordsPanel(words), mistakesPanel(mistakes)];
  const buttons = [`生词 ${words.length}`, `错题 ${mistakes.length}`].map((label, i) =>
    el('button', { type: 'button', role: 'tab', 'aria-selected': String(i === tab) }, label));
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    history.replaceState(null, '', i ? '#mistakes' : '#');
    renderHub(i);
  }));
  setContent(app, el('nav', { class: 'tabs', role: 'tablist' }, buttons),
    el('section', { class: 'tab-panel' }, panels[tab]));
}

function wordsPanel(words) {
  if (!words.length) {
    return el('p', { class: 'empty' }, '还没有收藏的生词。在课程的词汇页点 ☆，或在短语解释里点「收进生词本」。');
  }
  const due = store.dueWords().length;
  return [
    due
      ? el('a', { class: 'review-cta', href: '#review' },
        el('span', { class: 'big' }, `复习 ${due} 个词`), el('span', { class: 'small' }, '先回想意思，再翻面核对'))
      : el('p', { class: 'all-done' }, '今天要复习的词都复习完了。'),
    el('div', { class: 'vocab' }, words.map((w) => {
      const entry = w.entry ?? { word: w.word };
      return vocabCard(entry, {
        saved: true,
        onToggle: () => {
          store.toggleWord(entry, w.lessonId);
          renderHub(0);
          return false;
        },
        footer: el('p', { class: 'small' }, el('a', { href: lessonUrl(w.lessonId) }, `来自 ${w.lessonId} 的课程`)),
      });
    })),
  ];
}

// ---- 复习：一张一张翻卡片，认识就推迟，不认识本轮末尾再来一次 ----
function startReview() {
  const queue = store.dueWords();
  if (!queue.length) {
    history.replaceState(null, '', '#');
    return renderHub(0);
  }
  const total = queue.length;
  let doneCount = 0;

  const finish = () => {
    setContent(app, el('div', { class: 'review-done' },
      el('h1', {}, '复习完了'),
      el('p', { class: 'muted' }, `这一轮复习了 ${total} 个词，连续学习 ${store.getStreak()} 天。`),
      el('a', { class: 'cta', href: '#' }, '回到生词本')));
  };

  const show = () => {
    const w = queue[0];
    if (!w) return finish();
    const e = w.entry ?? { word: w.word };
    const back = el('div', { class: 'flash-back', hidden: true },
      e.meaning ? el('p', { class: 'meaning' }, e.meaning) : null,
      e.collocation ? el('p', { class: 'small' }, '搭配：', e.collocation) : null,
      e.example ? el('p', { class: 'small muted' }, e.example) : null);
    const reveal = el('button', { type: 'button', class: 'btn' }, '看意思');
    const answer = (known) => {
      store.reviewWord(w.word, w.lessonId, known);
      queue.shift();
      if (known) doneCount += 1;
      else queue.push(w);
      show();
    };
    const grade = el('div', { class: 'grade', hidden: true },
      el('button', { type: 'button', class: 'btn secondary', onclick: () => answer(false) }, '不认识'),
      el('button', { type: 'button', class: 'btn', onclick: () => answer(true) }, '认识'));
    reveal.addEventListener('click', () => { back.hidden = false; grade.hidden = false; reveal.hidden = true; });

    setContent(app,
      el('div', { class: 'review-top' },
        el('a', { href: '#' }, '结束复习'),
        el('span', { class: 'muted small' }, `${doneCount} / ${total}`)),
      el('progress', { class: 'review-progress', max: total, value: doneCount }),
      el('div', { class: 'flash' },
        el('div', { class: 'flash-word' }, e.word),
        el('div', { class: 'muted' }, [e.ipa, e.pos].filter(Boolean).join('  ')),
        back),
      reveal, grade);
  };
  show();
}

// ---- 错题：重做，答对就移出 ----
function mistakesPanel(list) {
  if (!list.length) return el('p', { class: 'empty' }, '没有错题。测验里答错的题会自动收到这里。');
  return [...list].reverse().map((m) => {
    const opts = m.options.map((text, oi) =>
      el('button', { type: 'button', class: 'opt' }, `${'ABCDEF'[oi] ?? oi + 1}. ${text}`));
    const result = el('p', { class: 'explain', hidden: true });
    opts.forEach((b, oi) => b.addEventListener('click', () => {
      opts.forEach((x, j) => {
        x.disabled = true;
        if (j === m.answer) x.classList.add('correct');
        else if (j === oi) x.classList.add('wrong');
      });
      const right = oi === m.answer;
      if (right) {
        store.resolveMistake(m.lessonId, m.qIndex);
        const tab = document.querySelectorAll('.tabs button')[1];
        if (tab) tab.textContent = `错题 ${store.getMistakes().length}`;
      }
      result.textContent = (right ? '答对了，已移出错题本。' : '还是错了，先留在错题本里。') + (m.explanation ? ` ${m.explanation}` : '');
      result.hidden = false;
    }));
    return el('div', { class: 'q' },
      el('div', { class: 'stem' }, m.question),
      opts, result,
      el('p', { class: 'small' }, el('a', { href: lessonUrl(m.lessonId) }, `来自 ${m.lessonId} 的课程`)));
  });
}

window.addEventListener('hashchange', route);
window.addEventListener('pageshow', (e) => { if (e.persisted) route(); });
route();
