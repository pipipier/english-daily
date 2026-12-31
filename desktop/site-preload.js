// 注入线上站点的课程页：把「当前句 + 播放进度」报给主进程，并执行主进程发来的播放命令。
// 不改站点代码，只看 DOM：正在读的句子带 .current，音频是 #audio。
const { ipcRenderer } = require('electron');

const timelines = new Map(); // 课程 id -> Promise<Map<句子 id, { start, end }>>
let audio = null;

const lessonId = () => new URLSearchParams(location.search).get('id');

function loadTimeline(id) {
  if (!timelines.has(id)) {
    const url = new URL(`output/${encodeURIComponent(id)}/article.json`, location.href);
    timelines.set(id, fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((a) => {
      const map = new Map();
      for (const p of a.paragraphs ?? []) {
        for (const s of p.sentences ?? []) {
          if (s.audio) map.set(s.id, { start: s.audio.start, end: s.audio.end });
        }
      }
      return map;
    }).catch((err) => {
      console.warn('读不到课程时间轴', err);
      timelines.delete(id);
      return new Map();
    }));
  }
  return timelines.get(id);
}

// 站点的循环按钮和语言按钮点一下换一种，当前是哪种写在 aria-label 里
const REPEAT_LABEL = { off: '循环：关', sentence: '单句循环', one: '单篇循环', list: '列表循环' };
const LANG_LABEL = { en: '显示：英文', both: '显示：中英文', zh: '显示：中文' };

function modeOf(buttonId, labels) {
  const label = document.getElementById(buttonId)?.getAttribute('aria-label');
  return Object.keys(labels).find((k) => labels[k] === label) ?? null;
}

// 一直点到变成想要的那种；最多点一圈
function setMode(buttonId, labels, target) {
  const btn = document.getElementById(buttonId);
  if (!btn || btn.hidden || !(target in labels)) return;
  for (let i = 0; i < Object.keys(labels).length && modeOf(buttonId, labels) !== target; i += 1) btn.click();
}

// 英文句子拆成几段：普通文字和重点短语（网页上带虚线的 .phrase）
function segmentsOf(sentEl) {
  return [...(sentEl?.querySelector('.en')?.childNodes ?? [])].map((n) => (
    { text: n.textContent, phrase: n.nodeType === Node.ELEMENT_NODE && n.classList.contains('phrase') }));
}

// 这句的重点短语和释义（网页上中文下面那排）
function phrasesOf(sentEl) {
  return [...(sentEl?.querySelectorAll('.zh-phrase') ?? [])].map((li) => {
    const text = li.querySelector('b')?.textContent ?? '';
    return { text, meaning: li.textContent.slice(text.length).trim() };
  });
}

let resolved = { key: null, timing: null }; // 当前句的起止时间（异步查到后缓存）

function report() {
  if (!audio) return;
  const id = lessonId();
  const sentEl = document.querySelector('.sent.current');
  const sid = sentEl?.dataset.id ?? null;
  const key = sid ? `${id}/${sid}` : null;
  if (key !== resolved.key) {
    resolved = { key, timing: null };
    if (key) {
      loadTimeline(id).then((map) => {
        if (resolved.key !== key) return;
        resolved.timing = map.get(sid) ?? null;
        if (resolved.timing) report();
      });
    }
  }
  ipcRenderer.send('player-state', {
    lessonId: id,
    title: document.querySelector('.lesson-head h1')?.textContent ?? '',
    sid,
    en: sentEl?.querySelector('.en')?.textContent ?? '',
    zh: sentEl?.querySelector('.zh-text')?.textContent ?? '',
    segments: segmentsOf(sentEl),
    phrases: phrasesOf(sentEl),
    start: resolved.timing?.start ?? null,
    end: resolved.timing?.end ?? null,
    time: audio.currentTime,
    rate: audio.playbackRate,
    playing: !audio.paused && !audio.ended,
    repeat: modeOf('btn-repeat', REPEAT_LABEL),
    pageLang: modeOf('btn-lang', LANG_LABEL),
    hasPrev: canClick(LESSON_BUTTONS.prevLesson),
    hasNext: canClick(LESSON_BUTTONS.nextLesson),
  });
}

// 站点自己的快捷键：← 上一句，→ 下一句，空格重听；这里直接借用
const KEYS = { prev: 'ArrowLeft', next: 'ArrowRight', replay: ' ' };

// 播放条上的上一篇 / 下一篇按钮；到头了按钮是 disabled，点了没反应
const LESSON_BUTTONS = { prevLesson: 'btn-prev-lesson', nextLesson: 'btn-next-lesson' };
const canClick = (buttonId) => document.getElementById(buttonId)?.disabled === false;

ipcRenderer.on('command', (_e, name, arg) => {
  if (!audio) return;
  if (name in LESSON_BUTTONS) document.getElementById(LESSON_BUTTONS[name])?.click();
  else if (name === 'toggle') document.getElementById('btn-play')?.click();
  else if (name === 'repeat') { setMode('btn-repeat', REPEAT_LABEL, arg); report(); }
  else if (name === 'pageLang') { setMode('btn-lang', LANG_LABEL, arg); report(); }
  else if (KEYS[name]) document.dispatchEvent(new KeyboardEvent('keydown', { key: KEYS[name], bubbles: true, cancelable: true }));
});

// 首页右上角加一个入口，在线上课程和本机课程库之间切换（本地课程的地址是 站点/local/）
function addLibrarySwitch() {
  const nav = document.querySelector('.topnav .nav-right');
  const title = document.querySelector('.topnav .site-title');
  if (!nav || !title) return; // 只有首页有站名
  const local = /\/local\/(index\.html)?$/.test(location.pathname);
  const link = document.createElement('a');
  link.href = local ? '../' : 'local/';
  link.textContent = local ? '在线课程' : '本地课程';
  link.style.marginRight = '8px';
  nav.prepend(link);
  if (local) title.textContent += ' · 本地';
}

window.addEventListener('DOMContentLoaded', () => {
  addLibrarySwitch();
  audio = document.getElementById('audio');
  const app = document.getElementById('app');
  if (!audio || !app) return; // 首页、生词本：没有播放器
  for (const ev of ['play', 'pause', 'ended', 'seeked', 'ratechange', 'timeupdate', 'loadedmetadata']) {
    audio.addEventListener(ev, report);
  }
  // 换句（.current 移动）或换课（整篇重建）
  new MutationObserver(report).observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  // 语言按钮在 #app 外面：点过以后等站点处理完再报一次
  document.addEventListener('click', () => setTimeout(report, 0));
  report();
});
