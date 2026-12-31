// 设置窗口：每改一项立刻发给主进程，悬浮窗实时变化
const controls = [...document.querySelectorAll('[data-key]')];

// 配色方案：一次改好几项颜色，之后仍可以单独调
const PRESETS = [
  { name: '白黄', textColor: '#ffffff', readColor: '#ffe066', zhColor: '#e5e7ea', bgColor: '#13171c', bgOpacity: 0 },
  { name: '深底', textColor: '#ffffff', readColor: '#ffe066', zhColor: '#c9ced6', bgColor: '#13171c', bgOpacity: 0.6 },
  { name: '浅底', textColor: '#1c2430', readColor: '#2a4a94', zhColor: '#68707a', bgColor: '#ffffff', bgOpacity: 0.85 },
  { name: '绿色', textColor: '#e9ffe9', readColor: '#4ade80', zhColor: '#c8e6c9', bgColor: '#0c1a12', bgOpacity: 0.5 },
];

const FORMAT = {
  fontSize: (v) => `${v}px`,
  bgOpacity: (v) => `${Math.round(v * 100)}%`,
};

function show(config) {
  for (const c of controls) {
    const value = config[c.dataset.key];
    if (c.classList.contains('seg')) {
      for (const b of c.children) b.setAttribute('aria-pressed', String(b.value === value));
    } else if (c.type === 'checkbox') c.checked = value;
    else c.value = String(value);
    const out = document.getElementById(`${c.dataset.key}-out`);
    if (out) out.textContent = FORMAT[c.dataset.key](value);
  }
  document.querySelector('[data-key="readColor"]').disabled = !config.karaoke;
}

for (const c of controls) {
  const key = c.dataset.key;
  if (c.classList.contains('seg')) {
    c.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) window.settings.set({ [key]: b.value });
    });
  } else {
    c.addEventListener('input', () => {
      const value = c.type === 'checkbox' ? c.checked : c.type === 'range' ? Number(c.value) : c.value;
      window.settings.set({ [key]: value });
    });
  }
}

const presetsEl = document.getElementById('presets');
for (const { name, ...colors } of PRESETS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.title = name;
  // 按钮本身就是预览：背景不透明度为 0 的方案用深灰代替透明
  b.style.background = colors.bgOpacity ? colors.bgColor : '#4a5058';
  b.style.color = colors.textColor;
  b.addEventListener('click', () => window.settings.set(colors));
  presetsEl.append(b);
}

document.getElementById('reset').addEventListener('click', () => window.settings.reset());
document.getElementById('reset-position').addEventListener('click', () => window.settings.resetPosition());

const KEY_SYMBOL = { Shift: '⇧', Alt: '⌥', CommandOrControl: '⌘', Left: '←', Right: '→', Space: '空格' };

window.settings.onChange(show);
window.settings.get().then(({ config, shortcuts }) => {
  show(config);
  const dl = document.getElementById('shortcuts');
  for (const s of shortcuts) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = s.label;
    dd.textContent = s.keys.split('+').map((k) => KEY_SYMBOL[k] ?? k).join(' ') + (s.failed ? '（被占用）' : '');
    if (s.failed) dd.className = 'failed';
    row.append(dt, dd);
    dl.append(row);
  }
});
