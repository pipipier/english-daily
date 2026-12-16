# English Daily 学习网站 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `pipeline.py` 每天生成的课程做成一个手机可用的静态学习网站（点句播放、跟读高亮、中文显隐、词汇、测验、本地学习记录），部署在 GitHub Pages，用 `publish.sh` 手动发布。

**Architecture:** 原生 HTML/CSS/JS（ES modules，无构建步骤），网站文件放在仓库根目录，直接读取已有的 `output/index.json` 和 `output/<id>/article.json`、`audio.mp3`。纯逻辑（学习记录、时间轴、短语切分、音频控制）与 DOM 渲染分文件，纯逻辑用 `node --test` 测试。

**Tech Stack:** HTML5 / CSS / JavaScript ES modules、`localStorage`、`<audio>`、Node 22 内置测试（`node:test`）、Bash、GitHub Pages。

**Spec:** `docs/superpowers/specs/2026-12-16-english-daily-website-design.md`

## Global Constraints

- 工作目录：`/Users/duanpeipei/Documents/English/english-daily`（git 仓库根 = 网站根）。
- 不安装任何 npm 依赖；不引入前端框架或构建工具。
- 不修改 `pipeline.py`、`prompts/`、`content/`、`output/` 的格式或内容。
- 所有资源路径用相对路径（网站部署在 `https://<用户名>.github.io/<仓库名>/` 子路径）。
- `fetch` 一律 `cache: "no-cache"`。
- `localStorage` 键名前缀 `ed:`：`ed:progress`、`ed:words`、`ed:prefs`。
- 界面文字用中文；手机优先，正文最大宽度 680px，正文字号 18px、行高 1.7；触控目标 ≥ 44px；跟随系统深色模式；播放条避开 `env(safe-area-inset-bottom)`。
- 页面必须显示 `article.ai_notice`。
- 每个 git commit 信息末尾加一行：`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（下文用第二个 `-m` 实现）。
- 不要执行 `git push`，除非用户明确同意（Task 7 只推到本地临时 bare 仓库做测试）。
- 本机预览：`python3 -m http.server 8123 --bind 127.0.0.1`，手机尺寸按 375×812 检查。

## File Structure

| 文件 | 职责 |
|---|---|
| `package.json` | 声明 `"type": "module"` 和 `npm test` |
| `.gitignore` / `.nojekyll` | 排除模型和虚拟环境 / 让 Pages 原样发布 |
| `assets/progress.js` | `createStore(storage)`：学习记录、收藏、偏好（纯逻辑） |
| `assets/timeline.js` | `buildTimeline`、`findSentenceAt`、`formatTime`（纯逻辑） |
| `assets/text.js` | `segmentSentence`：句中短语切分（纯逻辑） |
| `assets/data.js` | `fetchJSON`、`loadIndex`、`loadLesson`、`isValidId`、URL 拼接 |
| `assets/dom.js` | `el`、`setContent`、`showLoading`、`showError` |
| `assets/vocab.js` | `vocabCard`：生词卡片（课程页、生词本共用） |
| `assets/player.js` | `AudioController`：单句/全文播放（只依赖 audio 元素） |
| `assets/playbar.js` | `setupPlayback`：播放条 UI、高亮、自动滚动、语速 |
| `assets/home.js` / `index.html` | 首页 |
| `assets/lesson.js` / `lesson.html` | 课程页 |
| `assets/wordbook.js` / `wordbook.html` | 生词本 |
| `assets/style.css` | 全部样式 |
| `tests/*.test.js` | 单元测试 |
| `publish.sh` | 生成 → 合成 → 预览 → 提交 → 推送 |
| `README.md` | 增加"网站"一节 |

---

### Task 1: 项目骨架 + 学习记录模块 `progress.js`

**Files:**
- Create: `package.json`, `.nojekyll`, `assets/progress.js`, `tests/progress.test.js`
- Modify: `.gitignore`（确认含 `.venv/`）
- 同时把现有 `pipeline.py`、`prompts/`、`content/`、`output/`、`README.md`、`requirements.txt` 纳入 git

**Interfaces:**
- Produces:
  - `defaultStorage(): Storage | null`
  - `createStore(storage: Storage|null, opts?: { now?: () => string })` 返回对象：
    - `allProgress(): Record<id, LessonRecord>`
    - `getLesson(id): LessonRecord | null`
    - `saveAnswer(id, qIndex: number, choice: number, answerKey: number[]): LessonRecord`
    - `setDone(id, done: boolean): LessonRecord`
    - `getPrefs(): { showZh: boolean, rate: number }`
    - `setPrefs(patch): Prefs`
    - `getWords(): Array<{ word, lessonId, savedAt, entry }>`
    - `isSaved(word, lessonId): boolean`
    - `toggleWord(entry: { word, ... }, lessonId): boolean`（返回切换后是否已收藏）
  - `LessonRecord = { done: boolean, answers?: (number|null)[], score?: number, total?: number, doneAt?: string|null }`

- [ ] **Step 1: 建骨架文件**

`package.json`：

```json
{
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test tests/*.test.js"
  }
}
```

`.nojekyll`：空文件（`touch .nojekyll`）。

确认 `.gitignore` 内容为：

```
models/
.DS_Store
__pycache__/
*.pyc
.env
.venv/
```

- [ ] **Step 2: 提交现有文件和骨架**

```bash
git add .gitignore .nojekyll package.json pipeline.py prompts content output README.md requirements.txt
git status --short   # 确认没有 models/ 和 .venv/
git commit -m "chore: track pipeline, content and output; add site scaffold" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 3: 写失败的测试** `tests/progress.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../assets/progress.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}
const fixedNow = () => '2026-12-16T21:00:00.000Z';
const KEY = [1, 0, 2];

test('答完所有题后计算得分并标记完成', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  store.saveAnswer('d1', 0, 1, KEY);
  store.saveAnswer('d1', 1, 3, KEY);
  assert.equal(store.getLesson('d1').done, false);
  const rec = store.saveAnswer('d1', 2, 2, KEY);
  assert.deepEqual(rec, { done: true, answers: [1, 3, 2], score: 2, total: 3, doneAt: fixedNow() });
  assert.deepEqual(store.getLesson('d1'), rec);
});

test('已答的题不能改', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  store.saveAnswer('d1', 0, 1, KEY);
  const rec = store.saveAnswer('d1', 0, 2, KEY);
  assert.deepEqual(rec.answers, [1, null, null]);
});

test('手动标记完成与撤销，不影响得分', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  KEY.forEach((a, i) => store.saveAnswer('d1', i, a, KEY));
  const undone = store.setDone('d1', false);
  assert.equal(undone.done, false);
  assert.equal(undone.doneAt, null);
  assert.equal(undone.score, 3);
  const redone = store.setDone('d1', true);
  assert.equal(redone.done, true);
  assert.equal(redone.doneAt, fixedNow());
});

test('损坏或类型不对的数据返回默认值', () => {
  const store = createStore(memoryStorage({
    'ed:progress': '{oops',
    'ed:words': '{"a":1}',
    'ed:prefs': '[1]',
  }));
  assert.deepEqual(store.allProgress(), {});
  assert.deepEqual(store.getWords(), []);
  assert.deepEqual(store.getPrefs(), { showZh: false, rate: 1 });
});

test('storage 为 null 时照常工作但不保存', () => {
  const store = createStore(null, { now: fixedNow });
  const rec = store.saveAnswer('d1', 0, 1, KEY);
  assert.deepEqual(rec.answers, [1, null, null]);
  assert.equal(store.getLesson('d1'), null);
  assert.equal(store.toggleWord({ word: 'x' }, 'd1'), true);
});

test('setItem 抛错时静默忽略', () => {
  const storage = memoryStorage();
  storage.setItem = () => { throw new Error('QuotaExceeded'); };
  const store = createStore(storage);
  assert.doesNotThrow(() => store.setPrefs({ showZh: true }));
});

test('收藏生词按 word + lessonId 去重，可取消', () => {
  const store = createStore(memoryStorage(), { now: fixedNow });
  const entry = { word: 'purchase', meaning: '购买' };
  assert.equal(store.toggleWord(entry, 'd1'), true);
  assert.equal(store.toggleWord(entry, 'd2'), true);
  assert.equal(store.isSaved('purchase', 'd1'), true);
  assert.deepEqual(store.getWords()[0], { word: 'purchase', lessonId: 'd1', savedAt: fixedNow(), entry });
  assert.equal(store.toggleWord(entry, 'd1'), false);
  assert.equal(store.isSaved('purchase', 'd1'), false);
  assert.equal(store.getWords().length, 1);
});

test('偏好与默认值合并', () => {
  const store = createStore(memoryStorage());
  assert.deepEqual(store.setPrefs({ showZh: true }), { showZh: true, rate: 1 });
  assert.deepEqual(store.getPrefs(), { showZh: true, rate: 1 });
});
```

- [ ] **Step 4: 运行测试，确认失败**

Run: `npm test`
Expected: FAIL，报 `Cannot find module .../assets/progress.js`

- [ ] **Step 5: 实现** `assets/progress.js`

```js
// 学习记录：全部存在浏览器 localStorage，键名前缀 ed:
// 存储不可用或数据损坏时返回默认值，写入失败静默忽略。
const PREFIX = 'ed:';
const DEFAULT_PREFS = { showZh: false, rate: 1 };

export function defaultStorage() {
  try {
    const s = globalThis.localStorage;
    s.setItem(PREFIX + 'probe', '1');
    s.removeItem(PREFIX + 'probe');
    return s;
  } catch {
    return null;
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createStore(storage, { now = () => new Date().toISOString() } = {}) {
  function read(key, isValid, fallback) {
    try {
      const raw = storage?.getItem(PREFIX + key);
      if (raw == null) return fallback;
      const value = JSON.parse(raw);
      return isValid(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      storage?.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // 存不了就算了：页面功能不受影响
    }
  }

  const readProgress = () => read('progress', isPlainObject, {});
  const readWords = () => read('words', Array.isArray, []);
  const getPrefs = () => ({ ...DEFAULT_PREFS, ...read('prefs', isPlainObject, {}) });

  function updateLesson(id, fn) {
    const all = readProgress();
    const rec = fn({ done: false, ...(all[id] ?? {}) });
    all[id] = rec;
    write('progress', all);
    return rec;
  }

  return {
    allProgress: readProgress,
    getLesson: (id) => readProgress()[id] ?? null,

    saveAnswer(id, qIndex, choice, answerKey) {
      return updateLesson(id, (rec) => {
        const answers = Array.from({ length: answerKey.length }, (_, i) => rec.answers?.[i] ?? null);
        if (answers[qIndex] !== null) return { ...rec, answers }; // 已答过，不能改
        answers[qIndex] = choice;
        const next = { ...rec, answers };
        if (answers.every((a) => a !== null)) {
          next.score = answers.filter((a, i) => a === answerKey[i]).length;
          next.total = answerKey.length;
          next.done = true;
          next.doneAt = now();
        }
        return next;
      });
    },

    setDone(id, done) {
      return updateLesson(id, (rec) => ({ ...rec, done, doneAt: done ? now() : null }));
    },

    getPrefs,
    setPrefs(patch) {
      const prefs = { ...getPrefs(), ...patch };
      write('prefs', prefs);
      return prefs;
    },

    getWords: readWords,
    isSaved: (word, lessonId) => readWords().some((w) => w.word === word && w.lessonId === lessonId),
    toggleWord(entry, lessonId) {
      const words = readWords();
      const i = words.findIndex((w) => w.word === entry.word && w.lessonId === lessonId);
      if (i >= 0) {
        words.splice(i, 1);
        write('words', words);
        return false;
      }
      words.push({ word: entry.word, lessonId, savedAt: now(), entry });
      write('words', words);
      return true;
    },
  };
}
```

- [ ] **Step 6: 运行测试，确认通过**

Run: `npm test`
Expected: 8 个测试全部 PASS

- [ ] **Step 7: Commit**

```bash
git add assets/progress.js tests/progress.test.js
git commit -m "feat: localStorage-backed progress store" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: 纯逻辑工具 `timeline.js`、`text.js`、`data.js`

**Files:**
- Create: `assets/timeline.js`, `assets/text.js`, `assets/data.js`
- Test: `tests/timeline.test.js`, `tests/text.test.js`, `tests/data.test.js`

**Interfaces:**
- Produces:
  - `buildTimeline(article): Array<{ id: string, start: number, end: number }>`（按 start 升序，跳过没有 audio 的句子）
  - `findSentenceAt(timeline, t: number): string | null`（最后一个 `start <= t` 的句子；早于第一句返回 null；句间停顿和最后一句之后保持上一句）
  - `formatTime(sec: number): string`（`"m:ss"`，非数字按 0）
  - `segmentSentence(en: string, phrases?: Array<{ text }>): Array<{ text: string, phrase: number | null }>`
  - `class HttpError extends Error { status: number }`
  - `fetchJSON(url): Promise<any>`、`loadIndex()`、`loadLesson(id)`
  - `isValidId(id): boolean`（`YYYY-MM-DD`）
  - `audioUrl(id, file): string` → `output/<id>/<file>`
  - `lessonUrl(id): string` → `lesson.html?id=<id>`

- [ ] **Step 1: 写失败的测试**

`tests/timeline.test.js`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, findSentenceAt, formatTime } from '../assets/timeline.js';

const article = {
  paragraphs: [
    { sentences: [{ id: 'p1s1', audio: { start: 6.0, end: 8.0 } }, { id: 'p1s2', audio: { start: 8.5, end: 10.0 } }] },
    { sentences: [{ id: 'p2s1' }, { id: 'p2s2', audio: { start: 11.0, end: 13.0 } }] },
  ],
};

test('buildTimeline 跳过没有音频时间的句子', () => {
  assert.deepEqual(buildTimeline(article), [
    { id: 'p1s1', start: 6.0, end: 8.0 },
    { id: 'p1s2', start: 8.5, end: 10.0 },
    { id: 'p2s2', start: 11.0, end: 13.0 },
  ]);
});

test('findSentenceAt 边界', () => {
  const tl = buildTimeline(article);
  assert.equal(findSentenceAt(tl, 0), null);       // 第一句之前（标题、AI 提示）
  assert.equal(findSentenceAt(tl, 6.0), 'p1s1');
  assert.equal(findSentenceAt(tl, 8.2), 'p1s1');   // 句间停顿保持上一句
  assert.equal(findSentenceAt(tl, 9), 'p1s2');
  assert.equal(findSentenceAt(tl, 20), 'p2s2');    // 最后一句之后
  assert.equal(findSentenceAt([], 5), null);
});

test('formatTime', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(142.977), '2:22');
  assert.equal(formatTime(NaN), '0:00');
  assert.equal(formatTime(undefined), '0:00');
});
```

`tests/text.test.js`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentSentence } from '../assets/text.js';

test('没有短语时整句一段', () => {
  assert.deepEqual(segmentSentence('Hello there.'), [{ text: 'Hello there.', phrase: null }]);
});

test('不区分大小写匹配，保留原文大小写', () => {
  const en = 'Think about the last time you bought a coffee.';
  const phrases = [{ text: 'think about' }, { text: 'the last time' }];
  assert.deepEqual(segmentSentence(en, phrases), [
    { text: 'Think about', phrase: 0 },
    { text: ' ', phrase: null },
    { text: 'the last time', phrase: 1 },
    { text: ' you bought a coffee.', phrase: null },
  ]);
});

test('按出现位置排序，匹配不到、空文本、重叠的短语被跳过', () => {
  const en = 'We give up too easily.';
  const phrases = [{ text: 'easily' }, { text: 'missing' }, { text: '' }, { text: 'give up' }, { text: 'up too' }];
  assert.deepEqual(segmentSentence(en, phrases), [
    { text: 'We ', phrase: null },
    { text: 'give up', phrase: 3 },
    { text: ' too ', phrase: null },
    { text: 'easily', phrase: 0 },
    { text: '.', phrase: null },
  ]);
});
```

`tests/data.test.js`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidId, audioUrl, lessonUrl } from '../assets/data.js';

test('isValidId 只接受 YYYY-MM-DD', () => {
  assert.equal(isValidId('2026-12-16'), true);
  assert.equal(isValidId('2026-12-1'), false);
  assert.equal(isValidId('../index'), false);
  assert.equal(isValidId(null), false);
});

test('URL 拼接', () => {
  assert.equal(audioUrl('2026-12-16', 'audio.mp3'), 'output/2026-12-16/audio.mp3');
  assert.equal(lessonUrl('2026-12-16'), 'lesson.html?id=2026-12-16');
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: 新的 3 个测试文件 FAIL（模块不存在），progress 测试仍 PASS

- [ ] **Step 3: 实现**

`assets/timeline.js`：

```js
// 句子时间轴：用于跟读高亮和点句播放

export function buildTimeline(article) {
  const out = [];
  for (const p of article.paragraphs ?? []) {
    for (const s of p.sentences ?? []) {
      const a = s.audio;
      if (a && Number.isFinite(a.start) && Number.isFinite(a.end)) out.push({ id: s.id, start: a.start, end: a.end });
    }
  }
  return out.sort((x, y) => x.start - y.start);
}

// 返回最后一个已开始的句子：句间停顿和全文结束后保持上一句高亮
export function findSentenceAt(timeline, t) {
  let found = null;
  for (const s of timeline) {
    if (s.start <= t) found = s.id;
    else break;
  }
  return found;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
```

`assets/text.js`：

```js
// 把句子切成普通文本和短语两种片段；短语不区分大小写，取首次出现，重叠的后者跳过
export function segmentSentence(en, phrases = []) {
  const lower = en.toLowerCase();
  const hits = [];
  phrases.forEach((p, i) => {
    const needle = (p?.text ?? '').toLowerCase();
    if (!needle) return;
    const start = lower.indexOf(needle);
    if (start < 0) return;
    const end = start + needle.length;
    if (hits.some((h) => start < h.end && end > h.start)) return;
    hits.push({ start, end, i });
  });
  hits.sort((a, b) => a.start - b.start);

  const out = [];
  let pos = 0;
  for (const h of hits) {
    if (h.start > pos) out.push({ text: en.slice(pos, h.start), phrase: null });
    out.push({ text: en.slice(h.start, h.end), phrase: h.i });
    pos = h.end;
  }
  if (pos < en.length) out.push({ text: en.slice(pos), phrase: null });
  return out;
}
```

`assets/data.js`：

```js
// 读取 pipeline.py 产出的 JSON；no-cache 保证手机能看到新发布的课

export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status}: ${url}`);
    this.status = status;
  }
}

export async function fetchJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new HttpError(res.status, url);
  return res.json();
}

export const isValidId = (id) => typeof id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(id);
export const loadIndex = () => fetchJSON('output/index.json');
export const loadLesson = (id) => fetchJSON(`output/${id}/article.json`);
export const audioUrl = (id, file) => `output/${id}/${file}`;
export const lessonUrl = (id) => `lesson.html?id=${encodeURIComponent(id)}`;
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 全部 PASS（progress 8 + timeline 3 + text 3 + data 2）

- [ ] **Step 5: Commit**

```bash
git add assets/timeline.js assets/text.js assets/data.js tests/timeline.test.js tests/text.test.js tests/data.test.js
git commit -m "feat: timeline, phrase segmentation and data helpers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: 样式、DOM 工具和首页

**Files:**
- Create: `assets/style.css`, `assets/dom.js`, `index.html`, `assets/home.js`

**Interfaces:**
- Consumes: `loadIndex`, `lessonUrl`（data.js）；`createStore`, `defaultStorage`（progress.js）；`formatTime`（timeline.js）
- Produces（dom.js）:
  - `el(tag: string, attrs?: object, ...children): HTMLElement` —— 属性值为 `null/false` 时跳过，`true` 设为空属性，`on*` 键注册事件；children 可嵌套数组，`null/false` 跳过
  - `setContent(container, ...nodes)` —— 跳过 `null/false` 后 `replaceChildren`
  - `showLoading(container)`、`showError(container, message: string, retry: () => void)`

- [ ] **Step 1: 写 `assets/dom.js`**

```js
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
```

- [ ] **Step 2: 写 `assets/style.css`**

```css
:root {
  --bg: #faf8f5; --fg: #1f1f1f; --muted: #6b6b6b; --card: #ffffff; --line: #e6e2dc;
  --accent: #2f6f5e; --accent-soft: #e3f0ec; --hl: #fff1c2; --ok: #2e7d32; --bad: #c62828; --star: #e0a800;
  --bar-h: 60px; --safe-b: env(safe-area-inset-bottom, 0px);
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #161615; --fg: #ecebe8; --muted: #9a9893; --card: #20201f; --line: #33322f;
    --accent: #7cc4ae; --accent-soft: #1f332d; --hl: #3d3620; --ok: #81c784; --bad: #ef9a9a;
  }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; background: var(--bg); color: var(--fg);
  font: 17px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
}
main { max-width: 680px; margin: 0 auto; padding: 8px 16px 32px; }
a { color: var(--accent); }
h1 { font-size: 1.5rem; line-height: 1.3; margin: .4em 0 .2em; }
h2 { font-size: 1.15rem; margin: 2em 0 .6em; }
button { font: inherit; color: inherit; }
[hidden] { display: none !important; }
.muted { color: var(--muted); }
.center { text-align: center; }
.small { font-size: .875rem; }
.error {
  display: block; width: 100%; min-height: 44px; margin: 24px 0; padding: 12px;
  border: 1px dashed var(--bad); border-radius: 10px; background: none; color: var(--bad); cursor: pointer;
}

/* 顶栏 */
.topnav { display: flex; justify-content: space-between; align-items: center; min-height: 48px; }
.topnav a { display: inline-flex; align-items: center; min-height: 44px; text-decoration: none; }
.site-title { font-weight: 700; font-size: 1.2rem; }

/* 首页 */
.today {
  display: block; padding: 18px; border-radius: 14px; background: var(--card);
  border: 1px solid var(--line); color: inherit; text-decoration: none;
}
.today .label { font-size: .8rem; color: var(--accent); font-weight: 600; }
.today .en { font-size: 1.3rem; font-weight: 700; line-height: 1.3; margin: .3em 0 .1em; }
.meta { font-size: .85rem; color: var(--muted); }
.lesson-list { list-style: none; margin: 0; padding: 0; }
.lesson-list a {
  display: block; min-height: 44px; padding: 12px 0; border-bottom: 1px solid var(--line);
  color: inherit; text-decoration: none;
}
.lesson-list .en { font-weight: 600; }
.badge { color: var(--ok); font-weight: 600; white-space: nowrap; }

/* 课程页 */
body.lesson main { padding-bottom: calc(var(--bar-h) + var(--safe-b) + 32px); }
.ai-notice { font-size: .8rem; color: var(--muted); background: var(--accent-soft); padding: 8px 12px; border-radius: 8px; }
.article { font-size: 18px; line-height: 1.7; margin-top: 16px; }
.para { margin: 0 0 1.1em; }
.sent {
  display: block; padding: 4px 6px; margin: 0 -6px; border-radius: 6px; cursor: pointer;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  transition: background-color .2s;
}
.sent.no-audio { cursor: default; }
.sent.current { background: var(--hl); }
.sent .zh { display: none; font-size: .9rem; color: var(--muted); line-height: 1.5; margin-top: 2px; }
body.zh-on .sent .zh, .sent.zh-one .zh { display: block; }
.phrase {
  text-decoration: underline; text-decoration-color: var(--accent);
  text-decoration-thickness: 2px; text-underline-offset: 3px; cursor: pointer;
}

/* 生词卡片 */
.vocab { display: grid; gap: 10px; }
.card { position: relative; padding: 12px 52px 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; }
.card .word { font-weight: 700; font-size: 1.1rem; }
.card .ipa { color: var(--muted); margin-left: .4em; }
.card p { margin: .25em 0; }
.star {
  position: absolute; top: 4px; right: 4px; width: 44px; height: 44px;
  border: 0; background: none; font-size: 1.4rem; color: var(--line); cursor: pointer;
}
.star[aria-pressed="true"] { color: var(--star); }

/* 测验 */
.q { margin: 0 0 20px; }
.q .stem { font-weight: 600; margin-bottom: 8px; }
.opt {
  display: block; width: 100%; min-height: 44px; text-align: left; padding: 10px 12px; margin: 6px 0;
  border: 1px solid var(--line); border-radius: 10px; background: var(--card); cursor: pointer;
}
.opt:disabled { cursor: default; color: inherit; opacity: 1; }
.opt.correct { border-color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, var(--card)); }
.opt.wrong { border-color: var(--bad); background: color-mix(in srgb, var(--bad) 14%, var(--card)); }
.explain { font-size: .9rem; color: var(--muted); margin-top: 6px; }
.score { font-size: 1.1rem; font-weight: 700; }
.btn {
  display: block; width: 100%; min-height: 48px; margin: 24px 0; border: 0; border-radius: 12px;
  background: var(--accent); color: #fff; font-weight: 600; cursor: pointer;
}
.btn.secondary { background: var(--accent-soft); color: var(--accent); }

/* 播放条 */
.playbar {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 10;
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px calc(8px + var(--safe-b));
  background: var(--card); border-top: 1px solid var(--line);
}
.playbar button {
  min-width: 44px; height: 44px; padding: 0 10px; border: 0; border-radius: 22px;
  background: var(--accent-soft); color: var(--accent); font-weight: 600; cursor: pointer;
}
.playbar .play { background: var(--accent); color: #fff; font-size: 1.1rem; }
.playbar input[type="range"] { flex: 1; min-width: 0; accent-color: var(--accent); }
.playbar .time { font-size: .75rem; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.playbar .zh-toggle[aria-pressed="true"] { background: var(--accent); color: #fff; }

/* 短语卡片 */
.sheet-backdrop { position: fixed; inset: 0; z-index: 20; background: rgba(0, 0, 0, .35); }
.sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 21; max-width: 680px; margin: 0 auto;
  padding: 18px 18px calc(18px + var(--safe-b)); background: var(--card);
  border-radius: 16px 16px 0 0; box-shadow: 0 -4px 20px rgba(0, 0, 0, .15);
}
.sheet .close {
  position: absolute; top: 6px; right: 6px; width: 44px; height: 44px;
  border: 0; background: none; font-size: 1.3rem; color: var(--muted); cursor: pointer;
}
.sheet .term { font-size: 1.2rem; font-weight: 700; margin-right: 2.5em; }
```

- [ ] **Step 3: 写 `index.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>English Daily</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <main>
    <header class="topnav">
      <span class="site-title">English Daily</span>
      <a id="wordbook-link" href="wordbook.html">我的生词本</a>
    </header>
    <div id="app"></div>
  </main>
  <script type="module" src="assets/home.js"></script>
</body>
</html>
```

- [ ] **Step 4: 写 `assets/home.js`**

```js
import { loadIndex, lessonUrl } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { formatTime } from './timeline.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const localToday = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD（本地时区）

function badge(rec) {
  if (!rec?.done) return null;
  return el('span', { class: 'badge' }, rec.total ? `✓ ${rec.score}/${rec.total}` : '✓');
}

const meta = (l) => `${l.date} · ${l.topic} · ${l.level} · ${formatTime(l.duration)}`;

function latestCard(l, rec) {
  return el('a', { class: 'today', href: lessonUrl(l.id) },
    el('div', { class: 'label' }, l.date === localToday() ? '今天' : '最新'),
    el('div', { class: 'en' }, l.title.en),
    el('div', {}, l.title.zh),
    l.summary_zh ? el('p', { class: 'muted small' }, l.summary_zh) : null,
    el('div', { class: 'meta' }, meta(l), ' ', badge(rec)));
}

function listItem(l, rec) {
  return el('li', {}, el('a', { href: lessonUrl(l.id) },
    el('div', { class: 'en' }, l.title.en),
    el('div', { class: 'small' }, l.title.zh),
    el('div', { class: 'meta' }, meta(l), ' ', badge(rec))));
}

async function render() {
  showLoading(app);
  let index;
  try {
    index = await loadIndex();
  } catch (err) {
    console.error(err);
    showError(app, '加载失败，点击重试', render);
    return;
  }
  document.getElementById('wordbook-link').textContent = `我的生词本（${store.getWords().length}）`;
  const lessons = index.lessons ?? [];
  if (!lessons.length) {
    setContent(app, el('p', { class: 'muted center' }, '还没有课程'));
    return;
  }
  const progress = store.allProgress();
  const [latest, ...rest] = lessons;
  setContent(app,
    latestCard(latest, progress[latest.id]),
    rest.length ? el('h2', {}, '往期') : null,
    rest.length ? el('ul', { class: 'lesson-list' }, rest.map((l) => listItem(l, progress[l.id]))) : null);
}

// 从课程页返回时（浏览器往返缓存）刷新 ✓ 和生词数
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
render();
```

- [ ] **Step 5: 浏览器验证**

Run: `python3 -m http.server 8123 --bind 127.0.0.1`（后台），打开 `http://localhost:8123/`，视口 375×812。
Expected:
- 顶部 "English Daily" 和 "我的生词本（0）"
- 大卡片显示 2026-12-16 "Why Paying with Your Phone Feels Painless"，标签为"今天"或"最新"，含中文摘要和 `2026-12-16 · Money habits · B2 · 2:22`
- "往期"下列出 2026-12-15 一课
- 控制台无错误
- 临时把 `loadIndex` 的路径改错（或在 DevTools 里屏蔽 `index.json` 请求）时显示"加载失败，点击重试"按钮；恢复后点击按钮能加载。验证后改回。
- 系统切换深色模式，颜色正常可读

- [ ] **Step 6: Commit**

```bash
git add assets/style.css assets/dom.js index.html assets/home.js
git commit -m "feat: home page with lesson list" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: 课程页（正文、短语卡片、中文显隐、词汇、测验、完成标记）

本任务不接音频；播放条只启用"中文"按钮，播放控件在 Task 5 接上。

**Files:**
- Create: `lesson.html`, `assets/lesson.js`, `assets/vocab.js`

**Interfaces:**
- Consumes: `loadLesson`, `isValidId`, `HttpError`（data.js）；`el`, `setContent`, `showError`, `showLoading`（dom.js）；`createStore`, `defaultStorage`（progress.js）；`segmentSentence`（text.js）
- Produces:
  - `vocabCard(v: VocabEntry, opts: { saved: boolean, onToggle: () => boolean, footer?: Node }): HTMLElement`
  - `lesson.html` 中的元素 id：`app`、`playbar`、`btn-play`、`seek`、`time`、`btn-rate`、`btn-zh`、`sheet`、`sheet-backdrop`、`sheet-close`、`sheet-body`、`audio`
  - 正文结构：`section.article > div.para > div.sent[data-id]`（无音频时加 `no-audio` 类），句内 `span.en`（含 `span.phrase[data-phrase]`）和 `div.zh`
  - `lesson.js` 中模块级变量 `let playSentence = null;`，点句时调用 `playSentence?.(sentenceId)`；Task 5 给它赋值

- [ ] **Step 1: 写 `lesson.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>English Daily</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body class="lesson">
  <main>
    <header class="topnav">
      <a href="./">← 返回</a>
      <a href="wordbook.html">生词本</a>
    </header>
    <div id="app"></div>
  </main>

  <div class="playbar" id="playbar" hidden>
    <button type="button" class="play" id="btn-play" aria-label="播放">▶</button>
    <input type="range" id="seek" min="0" max="0" step="0.1" value="0" aria-label="播放进度">
    <span class="time" id="time">0:00 / 0:00</span>
    <button type="button" id="btn-rate" aria-label="语速">1×</button>
    <button type="button" class="zh-toggle" id="btn-zh" aria-pressed="false">中文</button>
  </div>

  <div class="sheet-backdrop" id="sheet-backdrop" hidden></div>
  <div class="sheet" id="sheet" role="dialog" aria-modal="true" hidden>
    <button type="button" class="close" id="sheet-close" aria-label="关闭">✕</button>
    <div id="sheet-body"></div>
  </div>

  <audio id="audio" preload="metadata"></audio>
  <script type="module" src="assets/lesson.js"></script>
</body>
</html>
```

- [ ] **Step 2: 写 `assets/vocab.js`**

```js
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
```

- [ ] **Step 3: 写 `assets/lesson.js`**

```js
import { loadLesson, isValidId, HttpError } from './data.js';
import { el, setContent, showError, showLoading } from './dom.js';
import { createStore, defaultStorage } from './progress.js';
import { segmentSentence } from './text.js';
import { vocabCard } from './vocab.js';

const store = createStore(defaultStorage());
const app = document.getElementById('app');
const id = new URLSearchParams(location.search).get('id');
let playSentence = null; // Task 5：由播放器提供
let doneBtn = null;

function notFound() {
  setContent(app,
    el('p', { class: 'center' }, '找不到这一课。'),
    el('p', { class: 'center' }, el('a', { href: './' }, '返回首页')));
}

async function init() {
  if (!isValidId(id)) return notFound();
  showLoading(app);
  let article;
  try {
    article = await loadLesson(id);
  } catch (err) {
    console.error(err);
    if (err instanceof HttpError && err.status === 404) return notFound();
    return showError(app, '加载失败，点击重试', init);
  }
  document.title = `${article.title.en} · English Daily`;
  const articleEl = renderArticle(article);
  setContent(app, renderHeader(article), articleEl, renderVocab(article), renderQuiz(article), renderDone());
  setupZh();
  setupSheet();
  // Task 5 在这里接入音频
}

function renderHeader(a) {
  return el('header', {},
    el('h1', {}, a.title.en),
    el('div', {}, a.title.zh),
    el('p', { class: 'meta' }, `${a.date} · ${a.topic} · ${a.level} · ${a.word_count} 词 · 约 ${a.reading_minutes} 分钟`),
    a.ai_notice ? el('p', { class: 'ai-notice' }, a.ai_notice) : null);
}

function renderSentence(s) {
  const en = el('span', { class: 'en' }, segmentSentence(s.en, s.phrases).map((seg) =>
    seg.phrase === null ? seg.text : el('span', { class: 'phrase', 'data-phrase': seg.phrase }, seg.text)));
  return el('div', { class: s.audio ? 'sent' : 'sent no-audio', 'data-id': s.id },
    en, s.zh ? el('div', { class: 'zh' }, s.zh) : null);
}

function renderArticle(a) {
  const wrap = el('section', { class: 'article' },
    a.paragraphs.map((p) => el('div', { class: 'para' }, p.sentences.map(renderSentence))));
  const byId = new Map(a.paragraphs.flatMap((p) => p.sentences).map((s) => [s.id, s]));

  // 长按（≥500ms）：只显示/隐藏这一句的中文；长按后的那次 click 被忽略
  let timer = null;
  let suppressClick = false;
  let startX = 0;
  let startY = 0;
  const cancelPress = () => { clearTimeout(timer); timer = null; };
  wrap.addEventListener('pointerdown', (e) => {
    const sentEl = e.target.closest('.sent');
    suppressClick = false;
    if (!sentEl) return;
    startX = e.clientX;
    startY = e.clientY;
    timer = setTimeout(() => {
      timer = null;
      suppressClick = true;
      sentEl.classList.toggle('zh-one');
    }, 500);
  });
  wrap.addEventListener('pointermove', (e) => {
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) cancelPress();
  });
  wrap.addEventListener('pointerup', cancelPress);
  wrap.addEventListener('pointercancel', cancelPress);
  wrap.addEventListener('contextmenu', (e) => { if (e.target.closest('.sent')) e.preventDefault(); });

  wrap.addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const sentEl = e.target.closest('.sent');
    if (!sentEl) return;
    const phraseEl = e.target.closest('.phrase');
    if (phraseEl) {
      openSheet(byId.get(sentEl.dataset.id)?.phrases?.[Number(phraseEl.dataset.phrase)]);
      return;
    }
    if (!sentEl.classList.contains('no-audio')) playSentence?.(sentEl.dataset.id);
  });
  return wrap;
}

function setupZh() {
  const btn = document.getElementById('btn-zh');
  const apply = (on) => {
    document.body.classList.toggle('zh-on', on);
    btn.setAttribute('aria-pressed', String(on));
  };
  apply(store.getPrefs().showZh);
  btn.addEventListener('click', () => apply(store.setPrefs({ showZh: !store.getPrefs().showZh }).showZh));
  document.getElementById('playbar').hidden = false;
}

const sheet = document.getElementById('sheet');
const backdrop = document.getElementById('sheet-backdrop');

function openSheet(p) {
  if (!p) return;
  setContent(document.getElementById('sheet-body'),
    el('div', { class: 'term' }, p.text, ' ', el('span', { class: 'muted small' }, p.pos ?? '')),
    p.meaning ? el('p', {}, p.meaning) : null,
    p.note ? el('p', { class: 'muted small' }, p.note) : null);
  sheet.hidden = false;
  backdrop.hidden = false;
}

function closeSheet() {
  sheet.hidden = true;
  backdrop.hidden = true;
}

function setupSheet() {
  backdrop.addEventListener('click', closeSheet);
  document.getElementById('sheet-close').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
}

function renderVocab(a) {
  if (!a.vocabulary?.length) return null;
  return el('section', {},
    el('h2', {}, `词汇（${a.vocabulary.length}）`),
    el('div', { class: 'vocab' }, a.vocabulary.map((v) => vocabCard(v, {
      saved: store.isSaved(v.word, id),
      onToggle: () => store.toggleWord(v, id),
    }))));
}

function renderQuiz(a) {
  const quiz = a.quiz ?? [];
  if (!quiz.length) return null;
  const key = quiz.map((q) => q.answer);
  const scoreEl = el('p', { class: 'score' });
  const showScore = (rec) => {
    if (rec?.total) scoreEl.textContent = `得分 ${rec.score} / ${rec.total}`;
    refreshDone();
  };

  const blocks = quiz.map((q, qi) => {
    const opts = q.options.map((text, oi) =>
      el('button', { type: 'button', class: 'opt' }, `${'ABCDEF'[oi] ?? oi + 1}. ${text}`));
    const explain = el('p', { class: 'explain', hidden: true }, q.explanation ?? '');
    const paint = (choice) => {
      opts.forEach((b, oi) => {
        b.disabled = true;
        if (oi === q.answer) b.classList.add('correct');
        else if (oi === choice) b.classList.add('wrong');
      });
      explain.hidden = false;
    };
    opts.forEach((b, oi) => b.addEventListener('click', () => {
      const rec = store.saveAnswer(id, qi, oi, key);
      paint(rec.answers[qi]);
      showScore(rec);
    }));
    const prev = store.getLesson(id)?.answers?.[qi];
    if (prev != null) paint(prev);
    return el('div', { class: 'q' }, el('div', { class: 'stem' }, `${qi + 1}. ${q.question}`), opts, explain);
  });

  showScore(store.getLesson(id));
  return el('section', {}, el('h2', {}, '测验'), blocks, scoreEl);
}

function renderDone() {
  doneBtn = el('button', { type: 'button', class: 'btn' });
  doneBtn.addEventListener('click', () => {
    store.setDone(id, !store.getLesson(id)?.done);
    refreshDone();
  });
  refreshDone();
  return doneBtn;
}

function refreshDone() {
  if (!doneBtn) return;
  const done = Boolean(store.getLesson(id)?.done);
  doneBtn.textContent = done ? '已完成（点击撤销）' : '标记完成';
  doneBtn.classList.toggle('secondary', done);
}

init();
```

- [ ] **Step 4: 运行单元测试（确保没破坏）**

Run: `npm test`
Expected: 全部 PASS

- [ ] **Step 5: 浏览器验证**（375×812，`http://localhost:8123/lesson.html?id=2026-12-16`）

Expected:
- 标题中英、`2026-12-16 · Money habits · B2 · 374 词 · 约 2 分钟`、AI 提示文字可见
- 正文分段，中文默认隐藏；短语有下划线（如第一句 "Think about"、"the last time"）
- 点短语：底部卡片显示短语、词性、释义、讲解；点遮罩/✕/Esc 关闭
- 长按某句约 0.5 秒：只显示该句中文，再长按隐藏；页面没有出现系统文字选择菜单
- 点底部"中文"：全部中文显示，按钮高亮；刷新后状态保持
- 词汇 14 张卡片；点 ★ 变黄，刷新后保持
- 测验：点选项后锁定、正确绿/错误红、显示解析；5 题答完显示"得分 X / 5"，按钮变"已完成（点击撤销）"；刷新后答案和得分恢复
- 返回首页：该课显示 `✓ X/5`，生词本数量正确
- `lesson.html?id=abc` 和 `lesson.html?id=2020-01-01` 都显示"找不到这一课。"
- 控制台无错误

- [ ] **Step 6: Commit**

```bash
git add lesson.html assets/lesson.js assets/vocab.js
git commit -m "feat: lesson page with phrases, translations, vocabulary and quiz" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: 音频播放（单句/全文、高亮、自动滚动、语速）

**Files:**
- Create: `assets/player.js`, `assets/playbar.js`, `tests/player.test.js`
- Modify: `assets/lesson.js`（加一个 import，`init()` 末尾接入）

**Interfaces:**
- Consumes: `findSentenceAt`, `buildTimeline`, `formatTime`（timeline.js）；`audioUrl`（data.js）；`store.getPrefs/setPrefs`
- Produces:
  - `class AudioController(audio: HTMLAudioElement-like, timeline, callbacks?: { onSentence(id|null), onTime(t, duration), onState(playing: boolean) })`
    - `playSentence(id)`、`playAll()`、`pause()`、`toggle()`、`seek(t)`、`setRate(r)`、`get paused`
  - `setupPlayback({ article, id, store, articleEl }): AudioController`

- [ ] **Step 1: 写失败的测试** `tests/player.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioController } from '../assets/player.js';

globalThis.requestAnimationFrame ??= () => 0;
globalThis.cancelAnimationFrame ??= () => {};

class FakeAudio extends EventTarget {
  constructor(readyState = 1) {
    super();
    this.readyState = readyState;
    this.currentTime = 0;
    this.duration = 30;
    this.paused = true;
    this.playbackRate = 1;
    this.defaultPlaybackRate = 1;
  }
  play() { this.paused = false; this.dispatchEvent(new Event('play')); return Promise.resolve(); }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  tick(t) { this.currentTime = t; this.dispatchEvent(new Event('timeupdate')); }
}

const timeline = [{ id: 'a', start: 6, end: 8 }, { id: 'b', start: 8.5, end: 10 }];

test('playSentence 跳到句首播放，到句尾暂停，并报告当前句', () => {
  const audio = new FakeAudio();
  const seen = [];
  const player = new AudioController(audio, timeline, { onSentence: (id) => seen.push(id) });
  player.playSentence('b');
  assert.equal(audio.currentTime, 8.5);
  assert.equal(audio.paused, false);
  audio.tick(9);
  assert.equal(audio.paused, false);
  audio.tick(10.05);
  assert.equal(audio.paused, true);
  assert.deepEqual(seen, ['b']);
});

test('playAll 不在句尾停', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.playSentence('a');
  player.pause();
  player.playAll();
  audio.tick(8.2);
  assert.equal(audio.paused, false);
});

test('seek 取消单句模式', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.playSentence('a');
  player.seek(7);
  audio.tick(9);
  assert.equal(audio.paused, false);
});

test('元数据未加载时，加载后再跳转', () => {
  const audio = new FakeAudio(0);
  const player = new AudioController(audio, timeline);
  player.playSentence('b');
  assert.equal(audio.currentTime, 0);
  audio.readyState = 1;
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 8.5);
});

test('setRate 同时设置 playbackRate 和 defaultPlaybackRate；onState 反映播放状态', () => {
  const audio = new FakeAudio();
  const states = [];
  const player = new AudioController(audio, timeline, { onState: (p) => states.push(p) });
  player.setRate(1.25);
  assert.equal(audio.playbackRate, 1.25);
  assert.equal(audio.defaultPlaybackRate, 1.25);
  player.toggle();
  player.toggle();
  assert.deepEqual(states, [true, false]);
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: `tests/player.test.js` FAIL（模块不存在）

- [ ] **Step 3: 实现 `assets/player.js`**

```js
import { findSentenceAt } from './timeline.js';

// 单句模式：#stopAt 为该句结束时间，到点自动暂停；全文模式：#stopAt 为 null
export class AudioController {
  #audio;
  #timeline;
  #byId;
  #stopAt = null;
  #current = null;
  #raf = 0;
  #onSentence;
  #onTime;

  constructor(audio, timeline, { onSentence = () => {}, onTime = () => {}, onState = () => {} } = {}) {
    this.#audio = audio;
    this.#timeline = timeline;
    this.#byId = new Map(timeline.map((s) => [s.id, s]));
    this.#onSentence = onSentence;
    this.#onTime = onTime;
    audio.addEventListener('timeupdate', () => this.#update());
    audio.addEventListener('loadedmetadata', () => onTime(audio.currentTime, audio.duration));
    audio.addEventListener('play', () => { onState(true); this.#loop(); });
    audio.addEventListener('pause', () => onState(false));
    audio.addEventListener('ended', () => { this.#stopAt = null; onState(false); });
  }

  get paused() { return this.#audio.paused; }

  playSentence(id) {
    const s = this.#byId.get(id);
    if (!s) return;
    this.#stopAt = s.end;
    this.#seekTo(s.start);
    this.#play();
  }

  playAll() {
    this.#stopAt = null;
    this.#play();
  }

  pause() { this.#audio.pause(); }

  toggle() {
    if (this.#audio.paused) this.playAll();
    else this.pause();
  }

  seek(t) {
    this.#stopAt = null;
    this.#seekTo(t);
    this.#update();
  }

  setRate(r) {
    this.#audio.playbackRate = r;
    this.#audio.defaultPlaybackRate = r;
  }

  // play() 必须在用户点击的同步调用栈里执行（iOS 限制）
  #play() {
    this.#audio.play()?.catch?.((err) => console.warn('无法播放音频', err));
  }

  #seekTo(t) {
    const a = this.#audio;
    if (a.readyState >= 1) a.currentTime = t;
    else a.addEventListener('loadedmetadata', () => { a.currentTime = t; }, { once: true });
  }

  #update() {
    const t = this.#audio.currentTime;
    if (this.#stopAt !== null && t >= this.#stopAt) {
      this.#stopAt = null;
      this.#audio.pause();
    }
    const id = findSentenceAt(this.#timeline, t);
    if (id !== this.#current) {
      this.#current = id;
      this.#onSentence(id);
    }
    this.#onTime(t, this.#audio.duration);
  }

  // timeupdate 约每 250ms 一次，播放期间用 rAF 补充检查，让单句停得更准
  #loop() {
    cancelAnimationFrame(this.#raf);
    const tick = () => {
      this.#update();
      if (!this.#audio.paused) this.#raf = requestAnimationFrame(tick);
    };
    this.#raf = requestAnimationFrame(tick);
  }
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 全部 PASS（含 player 5 个）

- [ ] **Step 5: 实现 `assets/playbar.js`**

```js
import { AudioController } from './player.js';
import { buildTimeline, formatTime } from './timeline.js';
import { audioUrl } from './data.js';

const RATES = [0.75, 1, 1.25];
const AUTO_SCROLL_PAUSE_MS = 3000;

export function setupPlayback({ article, id, store, articleEl }) {
  const audio = document.getElementById('audio');
  const playBtn = document.getElementById('btn-play');
  const seek = document.getElementById('seek');
  const timeEl = document.getElementById('time');
  const rateBtn = document.getElementById('btn-rate');

  if (!article.audio?.file) {
    for (const n of [playBtn, seek, timeEl, rateBtn]) n.hidden = true;
    return null;
  }

  audio.src = audioUrl(id, article.audio.file);
  const sentEls = new Map([...articleEl.querySelectorAll('.sent')].map((n) => [n.dataset.id, n]));
  let currentEl = null;
  let lastUserScroll = 0;
  for (const ev of ['touchmove', 'wheel']) {
    window.addEventListener(ev, () => { lastUserScroll = Date.now(); }, { passive: true });
  }

  const showTime = (t, duration) => {
    const d = Number.isFinite(duration) && duration > 0 ? duration : article.audio.duration ?? 0;
    seek.max = String(d);
    seek.value = String(t);
    timeEl.textContent = `${formatTime(t)} / ${formatTime(d)}`;
  };

  const player = new AudioController(audio, buildTimeline(article), {
    onSentence(sid) {
      currentEl?.classList.remove('current');
      currentEl = (sid && sentEls.get(sid)) || null;
      if (!currentEl) return;
      currentEl.classList.add('current');
      if (Date.now() - lastUserScroll > AUTO_SCROLL_PAUSE_MS) {
        currentEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
    onTime: showTime,
    onState(playing) {
      playBtn.textContent = playing ? '⏸' : '▶';
      playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
    },
  });

  showTime(0, article.audio.duration);
  playBtn.addEventListener('click', () => player.toggle());
  seek.addEventListener('input', () => player.seek(Number(seek.value)));

  const applyRate = (r) => {
    player.setRate(r);
    rateBtn.textContent = `${r}×`;
  };
  applyRate(store.getPrefs().rate);
  rateBtn.addEventListener('click', () => {
    const next = RATES[(RATES.indexOf(store.getPrefs().rate) + 1) % RATES.length];
    store.setPrefs({ rate: next });
    applyRate(next);
  });

  return player;
}
```

- [ ] **Step 6: 在 `assets/lesson.js` 接入**

在文件顶部 import 区加一行：

```js
import { setupPlayback } from './playbar.js';
```

把 `init()` 里的注释行

```js
  // Task 5 在这里接入音频
```

替换为：

```js
  const player = setupPlayback({ article, id, store, articleEl });
  if (player) playSentence = (sid) => player.playSentence(sid);
```

- [ ] **Step 7: 运行测试**

Run: `npm test`
Expected: 全部 PASS

- [ ] **Step 8: 浏览器验证**（375×812，`lesson.html?id=2026-12-16`）

Expected:
- 播放条显示 `0:00 / 2:22`、语速 `1×`
- 点 ▶：从头播放（先播 AI 提示和标题），变 ⏸；到第一句时该句高亮并滚到屏幕中部；之后高亮随句子移动
- 播放中用手指/滚轮滚动页面，3 秒内不会被拉回；3 秒后句子变化时恢复自动滚动
- 点任意一句：只播这一句，播完自动暂停（检查 `audio.currentTime` 停在该句 `audio.end` 附近，误差 < 0.1s），按钮回到 ▶；再点同一句重播
- 单句暂停后点 ▶：从当前位置连续播放，不再在句尾停
- 点短语：只弹卡片，不播放
- 长按句子：只切换中文，不播放
- 拖动进度条：跳转，时间文字更新
- 点语速：`1×` → `1.25×` → `0.75×` → `1×` 循环，播放速度相应变化；刷新后保持
- 控制台无错误

- [ ] **Step 9: Commit**

```bash
git add assets/player.js assets/playbar.js tests/player.test.js assets/lesson.js
git commit -m "feat: sentence playback, follow-along highlight and play bar" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: 生词本页面

**Files:**
- Create: `wordbook.html`, `assets/wordbook.js`

**Interfaces:**
- Consumes: `vocabCard`（vocab.js）；`el`, `setContent`（dom.js）；`lessonUrl`（data.js）；`store.getWords()`, `store.toggleWord(entry, lessonId)`

- [ ] **Step 1: 写 `wordbook.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>我的生词本 · English Daily</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <main>
    <header class="topnav">
      <a href="./">← 返回</a>
      <span class="site-title">我的生词本</span>
    </header>
    <div id="app"></div>
  </main>
  <script type="module" src="assets/wordbook.js"></script>
</body>
</html>
```

- [ ] **Step 2: 写 `assets/wordbook.js`**

```js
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
```

- [ ] **Step 3: 浏览器验证**（375×812）

Expected:
- 没有收藏时显示提示文字
- 在 2026-12-16 和 2026-12-15 两课各收藏 2 个词后，生词本显示 4 个，最近收藏的在最上面，每个有"来自 … 的课程"链接，点击进入对应课程
- 点 ★ 取消收藏：卡片立即消失；回到课程页，该词的 ★ 为未收藏
- 首页"我的生词本（N）"数量与这里一致（含从生词本返回首页时）

- [ ] **Step 4: Commit**

```bash
git add wordbook.html assets/wordbook.js
git commit -m "feat: word book page" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: 发布脚本 `publish.sh` 和 README

**Files:**
- Create: `publish.sh`
- Modify: `README.md`（在"## 每天自动运行"之前插入"## 网站"一节）

- [ ] **Step 1: 写 `publish.sh`**

```bash
#!/usr/bin/env bash
# 生成今天的课程 → 合成音频 → 本地预览 → 确认后提交并推送到 GitHub Pages
#
# 用法：
#   ./publish.sh                          今天的原稿不存在就生成，然后合成、预览、发布
#   ./publish.sh --no-generate            不调用 LLM：今天的原稿必须已存在（例如手动改过）
#   ./publish.sh --level B1 --voice uk    --level/--topic/--model 传给 generate，
#                                         --voice/--speed/--no-audio-notice 传给 build
# 环境变量：PORT（预览端口，默认 8000）
set -euo pipefail
cd "$(dirname "$0")"

TODAY=$(date +%F)
CONTENT="content/$TODAY.json"
GENERATE=1
GEN_ARGS=()
BUILD_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-generate) GENERATE=0; shift ;;
    --level|--topic|--model) GEN_ARGS+=("$1" "${2:?$1 需要一个值}"); shift 2 ;;
    --voice|--speed) BUILD_ARGS+=("$1" "${2:?$1 需要一个值}"); shift 2 ;;
    --no-audio-notice) BUILD_ARGS+=("$1"); shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "未知参数：$1（--help 查看用法）" >&2; exit 2 ;;
  esac
done

if ! git remote get-url origin >/dev/null 2>&1; then
  echo "还没有设置 GitHub 远程仓库：git remote add origin <仓库地址>" >&2
  exit 1
fi

PY=python3
[[ -x .venv/bin/python ]] && PY=.venv/bin/python

if [[ -f "$CONTENT" ]]; then
  echo "==> $CONTENT 已存在，跳过生成"
elif [[ $GENERATE -eq 0 ]]; then
  echo "找不到 $CONTENT（使用了 --no-generate）" >&2
  exit 1
else
  echo "==> 生成 $CONTENT"
  # macOS 自带 bash 3.2：空数组要这样展开，否则 set -u 会报错
  "$PY" pipeline.py generate --date "$TODAY" ${GEN_ARGS[@]+"${GEN_ARGS[@]}"}
fi

echo "==> 合成音频"
"$PY" pipeline.py build "$CONTENT" ${BUILD_ARGS[@]+"${BUILD_ARGS[@]}"}

PORT=${PORT:-8000}
URL="http://localhost:$PORT/lesson.html?id=$TODAY"
"$PY" -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true' EXIT
sleep 1
echo "==> 本地预览：$URL"
command -v open >/dev/null && open "$URL" || true

read -r -p "检查无误后按回车发布，输入 n 取消：" ANSWER || ANSWER=""
if [[ "$ANSWER" == "n" || "$ANSWER" == "N" ]]; then
  echo "已取消，没有提交。"
  exit 0
fi
kill "$SERVER" 2>/dev/null || true

git add output content
if git diff --cached --quiet; then
  echo "==> 没有新变化，不需要提交"
else
  git commit -q -m "lesson $TODAY"
  echo "==> 已提交 lesson $TODAY"
fi
git push -q origin HEAD

REMOTE=$(git remote get-url origin)
if [[ "$REMOTE" =~ github\.com[:/]([^/]+)/([^/]+)$ ]]; then
  REPO=${BASH_REMATCH[2]%.git}
  echo "==> 已推送，约 1–2 分钟后生效：https://${BASH_REMATCH[1]}.github.io/$REPO/"
else
  echo "==> 已推送"
fi
```

Run: `chmod +x publish.sh`

- [ ] **Step 2: 测试参数处理**

Run: `./publish.sh --help`
Expected: 打印用法注释，退出码 0

Run: `./publish.sh --bogus; echo "exit=$?"`
Expected: `未知参数：--bogus…`，`exit=2`

Run: `./publish.sh; echo "exit=$?"`（此时还没有 origin）
Expected: `还没有设置 GitHub 远程仓库…`，`exit=1`

- [ ] **Step 3: 用本地临时 bare 仓库做端到端测试**（不会推到 GitHub；今天的原稿已存在，所以不会调用 LLM）

```bash
SCRATCH=/private/tmp/claude-501/s/563473671301/scratchpad
rm -rf "$SCRATCH/fake-origin.git" && git init -q --bare "$SCRATCH/fake-origin.git"
git remote add origin "$SCRATCH/fake-origin.git"
printf '\n' | PORT=8124 ./publish.sh --no-generate
git --git-dir="$SCRATCH/fake-origin.git" log --oneline -3
git remote remove origin
```

Expected:
- 输出 "已存在，跳过生成"、build 日志、"本地预览：http://localhost:8124/lesson.html?id=2026-12-16"
- 若 build 重新生成的文件和已提交的相同则显示"没有新变化"，否则提交 `lesson 2026-12-16`
- 最后显示 "==> 已推送"（本地路径不匹配 github.com）
- fake origin 的 log 里能看到最新提交
- 执行后 `lsof -i :8124` 无输出（预览服务器已关闭）
- 取消分支：再执行 `git remote add origin "$SCRATCH/fake-origin.git"; printf 'n\n' | PORT=8124 ./publish.sh --no-generate; git remote remove origin`，Expected 输出"已取消，没有提交。"

- [ ] **Step 4: 更新 `README.md`**

在 `## 每天自动运行` 一行之前插入：

````markdown
## 网站

仓库根目录就是一个静态网站（`index.html` / `lesson.html` / `wordbook.html` + `assets/`），直接读取 `output/` 里的课程，用 GitHub Pages 免费托管，手机打开即可学习：点句播放、跟读高亮、中文显隐、短语释义、词汇收藏、测验。学习记录只保存在当前浏览器里。

### 第一次部署

1. 在 GitHub 新建一个**公开**仓库（不要勾选初始化 README）。
2. 在本目录执行：
   ```bash
   git remote add origin https://github.com/<用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 仓库 Settings → Pages → Build and deployment：Source 选 "Deploy from a branch"，Branch 选 `main`、`/ (root)`，保存。
4. 1–2 分钟后打开 `https://<用户名>.github.io/<仓库名>/`。

`models/`（语音模型）和 `.venv/` 已在 `.gitignore` 中排除，不会上传。

### 每天发布

```bash
export ANTHROPIC_API_KEY=sk-...   # 只在需要生成新原稿时用到
./publish.sh                      # 生成 → 合成音频 → 浏览器预览 → 回车确认后提交并推送
./publish.sh --no-generate        # 今天的原稿已手动写好/改好，只合成和发布
./publish.sh --help
```

### 本地预览和测试

```bash
python3 -m http.server 8000       # 然后打开 http://localhost:8000/
npm test                          # 纯逻辑单元测试（只需要 Node，不用安装依赖）
```

每课音频约 1.7 MB，GitHub 仓库建议控制在 1 GB 以内（约 1.5 年的量）。

````

- [ ] **Step 5: Commit**

```bash
git add publish.sh README.md
git status --short   # 确认 output/ content/ 没有意外改动未提交（端到端测试若产生提交已在 Step 3 完成）
git commit -m "feat: publish script and website docs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: 整体验证

**Files:** 无新增（发现问题就在对应文件修复并单独提交）

- [ ] **Step 1: 单元测试**

Run: `npm test`
Expected: 全部 PASS（progress 8、timeline 3、text 3、data 2、player 5）

- [ ] **Step 2: 清空本地记录后，按设计文档"测试"一节在 375×812 下完整走一遍**

在 DevTools 执行 `localStorage.clear()` 后依次检查：首页列表与 ✓、点句播放与停止、全文播放、高亮与自动滚动、中文开关与长按单句、短语卡片、测验与得分恢复、标记完成/撤销、生词本收藏/取消、`index.json` 加载失败时的重试按钮、深色模式。每项记录通过/不通过。

- [ ] **Step 3: 无痕/禁用存储**

打开课程页后在 Console 执行 `Storage.prototype.setItem = () => { throw new Error('QuotaExceeded'); }`，然后答题、收藏、切换中文和语速。
Expected: 页面功能正常，控制台无未捕获异常。

- [ ] **Step 4: 交给用户**

告诉用户剩下需要他们操作的步骤（README "第一次部署" 1–3 步），推送前征得同意，上线后请用户用手机打开实际验证（尤其 iPhone 上点句播放、长按、底部安全区）。
