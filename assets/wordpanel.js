import { el, setContent } from './dom.js';
import { collectWords, pickRound, makeQuestion } from './drill.js';
import { localDate } from './study.js';

const ROUND = 10;

// 右侧的「今日生词」：单词/短语列表 + 小测试。宽屏固定在右边，窄屏从右侧滑出
export function createWordPanel({ store }) {
  const panel = document.getElementById('words');
  const backdrop = document.getElementById('words-backdrop');
  const openBtn = document.getElementById('btn-words');
  let article = null;
  let groups = { words: [], phrases: [] };
  let tab = 'words';
  let testing = false;

  const all = () => [...groups.words, ...groups.phrases];
  const title = () => {
    if (article.date === localDate()) return '今日生词';
    const [, m, d] = article.date.split('-');
    return `${Number(m)}月${Number(d)}日生词`;
  };

  function setOpen(on) {
    document.body.classList.toggle('words-open', on);
    backdrop.hidden = !on;
    openBtn.setAttribute('aria-expanded', String(on));
    if (on) panel.querySelector('.words-close')?.focus();
    else if (panel.contains(document.activeElement)) openBtn.focus();
  }
  openBtn.addEventListener('click', () => setOpen(true));
  backdrop.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('words-open')) setOpen(false);
  });

  const head = (text, ...extra) => el('div', { class: 'words-head' },
    el('h2', {}, text), ...extra,
    el('button', { type: 'button', class: 'words-close', 'aria-label': '关闭生词栏', onclick: () => setOpen(false) }, '✕'));

  function saveStar(item) {
    const btn = el('button', { type: 'button', class: 'star' });
    const paint = (saved) => {
      btn.textContent = saved ? '★' : '☆';
      btn.setAttribute('aria-pressed', String(saved));
      btn.setAttribute('aria-label', `${saved ? '移出' : '收进'}生词本：${item.word}`);
    };
    paint(store.isSaved(item.word, article.id));
    btn.addEventListener('click', () => paint(store.toggleWord(item, article.id)));
    return btn;
  }

  function renderList() {
    testing = false;
    const known = store.getKnown(article.id);
    const total = all().length;
    const done = all().filter((w) => known[w.word]).length;
    const tabBtn = (key, label) => el('button', {
      type: 'button', class: 'words-tab', 'aria-pressed': String(tab === key),
      onclick: () => { tab = key; renderList(); panel.querySelector('.words-tab[aria-pressed="true"]').focus(); },
    }, `${label} ${groups[key].length}`);
    setContent(panel,
      head(title()),
      el('div', { class: 'words-test' },
        el('button', { type: 'button', class: 'btn', onclick: startTest }, done === total ? '再测一遍' : done ? '继续测试' : '开始测试'),
        el('p', { class: 'muted small' }, `已答对 ${done} / ${total}`)),
      el('div', { class: 'words-tabs', role: 'group', 'aria-label': '单词或短语' }, tabBtn('words', '单词'), tabBtn('phrases', '短语')),
      el('ul', { class: 'words-list' }, groups[tab].map((w) => el('li', {},
        el('div', {},
          el('span', { class: 'w' }, w.word),
          w.ipa ? el('span', { class: 'ipa' }, w.ipa) : null,
          known[w.word] ? el('span', { class: 'known', title: '测试答对过' }, '✓ 答对过') : null,
          el('div', { class: 'm' }, tab === 'words' ? `${w.pos ?? ''} ` : '', w.meaning)),
        saveStar(w)))));
  }

  // 一轮 10 题：答错的排到最后再来一次；只有第一次就答对才算掌握
  function startTest() {
    testing = true;
    const pool = all();
    const queue = pickRound(pool, store.getKnown(article.id), ROUND).map((item) => ({ item, retry: false }));
    const total = queue.length;
    const missed = [];
    let passed = 0;

    const quit = () => el('button', { type: 'button', class: 'words-quit', onclick: renderList }, '结束');
    const finish = () => {
      setContent(panel, head('测试完成'),
        el('p', { class: 'score' }, `${total - missed.length} / ${total}`),
        el('p', { class: 'muted small' }, missed.length ? '一次答对的题数。下面这些还不熟：' : '全部一次答对。'),
        missed.length ? el('ul', { class: 'words-list' }, missed.map((w) => el('li', {},
          el('div', {}, el('span', { class: 'w' }, w.word), el('div', { class: 'm' }, w.meaning)), saveStar(w)))) : null,
        el('button', { type: 'button', class: 'btn', onclick: startTest }, '再来一轮'),
        el('button', { type: 'button', class: 'btn secondary', onclick: renderList }, '回到生词'));
      panel.scrollTop = 0;
      panel.querySelector('.btn').focus();
    };

    const next = () => {
      const cur = queue.shift();
      if (!cur) return finish();
      const { item, retry } = cur;
      const q = makeQuestion(item, pool, { toZh: Math.random() < 0.5 });
      const feedback = el('div', { class: 'feedback', 'aria-live': 'polite' });
      const buttons = q.options.map((o) => el('button', { type: 'button', class: 'option', onclick: (e) => answer(o, e.currentTarget) }, o.label));
      const answer = (o, btn) => {
        buttons.forEach((b, i) => {
          b.disabled = true;
          if (q.options[i].correct) b.classList.add('right');
        });
        if (!o.correct) btn.classList.add('wrong');
        if (!retry) {
          store.setKnown(article.id, item.word, o.correct);
          if (!o.correct) missed.push(item);
        }
        if (o.correct) passed += 1;
        else queue.push({ item, retry: true });
        const go = el('button', { type: 'button', class: 'btn', onclick: next }, queue.length ? '下一题' : '看结果');
        setContent(feedback,
          el('p', { class: o.correct ? 'ok' : 'bad' }, o.correct ? '答对了' : '答错了，稍后再考一次'),
          el('p', { class: 'answer' }, el('b', {}, item.word), ` ${item.meaning}`),
          item.example ? el('p', { class: 'eg' }, item.example) : null,
          item.note ? el('p', { class: 'muted small' }, item.note) : null,
          go);
        go.focus();
        go.scrollIntoView({ block: 'nearest' });
      };
      setContent(panel,
        head('测试', quit()),
        el('progress', { class: 'review-progress', max: total, value: passed, 'aria-label': '测试进度' }),
        el('p', { class: 'muted small' }, q.toZh ? '选出意思' : '选出对应的英文', retry ? '（再考一次）' : ''),
        el('p', { class: q.toZh ? 'prompt en' : 'prompt' }, q.prompt),
        el('div', { class: 'options' }, buttons),
        feedback);
      panel.scrollTop = 0;
    };
    next();
  }

  return {
    show(a) {
      article = a;
      groups = collectWords(a);
      const has = all().length > 0;
      if (!groups[tab].length) tab = groups.words.length ? 'words' : 'phrases';
      panel.hidden = !has;
      openBtn.hidden = !has;
      document.body.classList.toggle('has-words', has);
      if (has) renderList();
      else setOpen(false);
    },
    hide() {
      panel.hidden = true;
      openBtn.hidden = true;
      document.body.classList.remove('has-words');
      setOpen(false);
    },
    // 在别处收藏/取消后同步星标；测试进行中不打断
    refresh() { if (article && !testing) renderList(); },
  };
}
