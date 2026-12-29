import { el, setContent, icon } from './dom.js';
import { collectWords, pickRound, makeQuestion } from './drill.js';
import { localDate } from './study.js';

const ROUND = 10;

// 右侧的「今日生词」：单词和短语列表 + 小测试。宽屏固定在右边，窄屏从右侧滑出
export function createWordPanel({ store }) {
  const panel = document.getElementById('words');
  const backdrop = document.getElementById('words-backdrop');
  const openBtn = document.getElementById('btn-words');
  let article = null;
  let items = []; // 单词在前，短语在后
  let testing = false;

  let undo = null; // 刚标为 easy 的词，可以撤销

  const visible = () => items.filter((w) => !store.isEasy(w.word));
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
    el('button', { type: 'button', class: 'words-close', 'aria-label': '关闭生词栏', onclick: () => setOpen(false) }, icon('close')));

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

  const easyBtn = (item, onclick) => el('button', {
    type: 'button', class: 'easy mark', 'aria-label': `标为 easy，以后不再出现：${item.word}`, title: '标为 easy，以后不再出现', onclick,
  }, icon('check'));

  function markEasy(item) {
    // 标记后这一行会消失，把焦点交给「撤销」
    store.setEasy(item, true);
    undo = item;
    renderList();
    panel.querySelector('.undo button').focus({ preventScroll: true });
  }

  function renderEasy() {
    testing = true; // 离开列表页，refresh 不要打断
    undo = null;
    const list = store.getEasy();
    setContent(panel,
      head('标为 easy 的词', el('button', { type: 'button', class: 'words-quit', onclick: renderList }, '返回')),
      el('p', { class: 'muted small' }, list.length ? '这些词不会出现在每天的列表和测试里。' : '没有标为 easy 的词。'),
      el('ul', { class: 'words-list' }, list.map((w) => el('li', {},
        el('div', {}, el('span', { class: 'w' }, w.word), el('div', { class: 'm' }, w.meaning ?? '')),
        el('button', {
          type: 'button', class: 'easy', 'aria-label': `恢复：${w.word}`,
          onclick: () => { store.setEasy(w, false); renderEasy(); panel.querySelector('.words-quit').focus(); },
        }, '恢复')))));
    panel.scrollTop = 0;
    panel.querySelector('.words-quit').focus();
  }

  function renderList() {
    const top = testing ? 0 : panel.scrollTop;
    testing = false;
    const known = store.getKnown(article.id);
    const rows = visible();
    const total = rows.length;
    const done = rows.filter((w) => known[w.word]).length;
    const easyCount = store.getEasy().length;
    setContent(panel,
      head(title()),
      total === 0 ? null : el('div', { class: 'words-test' },
        el('button', { type: 'button', class: 'btn', onclick: startTest }, done === total ? '再测一遍' : done ? '继续测试' : '开始测试'),
        el('p', { class: 'muted small' }, `已答对 ${done} / ${total}`)),
      rows.length ? null : el('p', { class: 'muted small' }, '这篇的词都标为 easy 了。'),
      el('ul', { class: 'words-list' }, rows.map((w) => el('li', {},
        el('div', { class: 'grow' },
          el('span', { class: 'w' }, w.word),
          w.ipa ? el('span', { class: 'ipa' }, w.ipa) : null,
          known[w.word] ? el('span', { class: 'known', title: '测试答对过' }, '✓ 答对过') : null,
          el('div', { class: 'm' }, `${w.pos ?? ''} `, w.meaning)),
        easyBtn(w, () => markEasy(w)),
        saveStar(w)))),
      easyCount ? el('button', { type: 'button', class: 'words-quit', onclick: renderEasy }, `标为 easy 的词 ${easyCount}`) : null,
      undo ? el('p', { class: 'undo', role: 'status' }, el('span', {}, el('b', {}, undo.word), ' 以后不再出现'),
        el('button', { type: 'button', onclick: () => { store.setEasy(undo, false); undo = null; renderList(); panel.querySelector('.words-test .btn').focus({ preventScroll: true }); } }, '撤销')) : null);
    panel.scrollTop = top;
  }

  // 一轮 10 题：答错的排到最后再来一次；只有第一次就答对才算掌握
  function startTest() {
    testing = true;
    undo = null;
    if (!visible().length) return renderList();
    const pool = items; // 干扰项可以用 easy 的词，题目不会
    const queue = pickRound(visible(), store.getKnown(article.id), ROUND).map((item) => ({ item, retry: false }));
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

    // 答对后可以直接标为 easy，再点一次取消
    const easyToggle = (item) => {
      const btn = el('button', { type: 'button', class: 'easy' });
      const paint = () => {
        const on = store.isEasy(item.word);
        btn.textContent = on ? '✓ 以后不再出现' : '标为 easy，以后不再出现';
        btn.setAttribute('aria-pressed', String(on));
      };
      btn.addEventListener('click', () => { store.setEasy(item, !store.isEasy(item.word)); paint(); });
      paint();
      return btn;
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
          o.correct ? easyToggle(item) : null,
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
      undo = null;
      const { words, phrases } = collectWords(a);
      items = [...words, ...phrases];
      const has = items.length > 0;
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
