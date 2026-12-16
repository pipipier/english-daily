import { el } from './dom.js';

// 生词卡片：onToggle() 执行收藏/取消并返回新的收藏状态
export function vocabCard(v, { saved, onToggle, footer = null }) {
  const star = el('button', {
    type: 'button', class: 'star', 'aria-label': `收藏 ${v.word}`, 'aria-pressed': String(saved),
  }, '★');
  star.addEventListener('click', () => star.setAttribute('aria-pressed', String(onToggle())));
  return el('div', { class: 'card' },
    el('div', {},
      el('span', { class: 'word' }, v.word),
      v.ipa ? el('span', { class: 'ipa' }, v.ipa) : null,
      ' ',
      el('span', { class: 'muted small' }, v.pos ?? '')),
    v.meaning ? el('p', {}, v.meaning) : null,
    v.collocation ? el('p', { class: 'small' }, '搭配：', v.collocation) : null,
    v.example ? el('p', { class: 'small muted' }, v.example) : null,
    footer,
    star);
}
