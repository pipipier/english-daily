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

export function setContent(container, ...nodes) {
  container.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
}

export function showLoading(container) {
  setContent(container, el('p', { class: 'muted center' }, '加载中…'));
}

export function showError(container, message, retry) {
  setContent(container, el('button', { type: 'button', class: 'error', onclick: retry }, message));
}
