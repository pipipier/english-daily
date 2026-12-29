// 极简 DOM 工具

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c != null && c !== false) node.append(c);
  }
  return node;
}

// 图标：assets/icons.svg 里的一个 <symbol>；按钮只放图标时要另给 aria-label 和 title
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ class: 'icon', width: 22, height: 22, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', `assets/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

export function setContent(container, ...nodes) {
  container.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
}

export function showLoading(container) {
  setContent(container, el('p', { class: 'muted center' }, '加载中…'));
}

export function showError(container, message, retry) {
  setContent(container, el('button', { type: 'button', class: 'error', onclick: retry }, message));
}
