# English Daily 学习网站 设计文档

日期：2026-12-16

## 目标

把 `pipeline.py` 每天生成的课程（`output/<日期>/article.json` + `audio.mp3`）做成一个手机上能用的学习网站，用于阅读和听力练习。只供本人使用，但网址公开可访问（不做登录）。

## 已确定的决策

| 问题 | 决定 |
|---|---|
| 访问方式 | 部署到网上，手机和电脑都能用 |
| 访问权限 | 公开，不加登录/密码 |
| 技术方案 | 纯静态网页（原生 HTML/CSS/JS，无构建步骤）+ GitHub Pages |
| 内容更新 | 手动：运行 `publish.sh`，本地预览后确认再推送 |
| 功能 | 点句播放 + 跟读高亮、中文显隐、词汇与测验、本地学习记录 |
| 学习记录 | 只存浏览器 `localStorage`，不跨设备同步 |

## 不做的事（YAGNI）

用户账号、跨设备同步、后端服务器、评论/分享、前端框架和构建工具、自动定时生成。

## 文件结构

```
english-daily/              ← git 仓库根目录 = 网站根目录
├── index.html              ← 首页：今日 + 往期列表 + 生词本入口
├── lesson.html             ← 课程页：lesson.html?id=YYYY-MM-DD
├── wordbook.html           ← 我的生词本
├── package.json            ← 只为声明 ES module 和 npm test，无依赖
├── assets/
│   ├── style.css           ← 手机优先样式
│   ├── data.js             ← 读取 index.json / article.json（no-cache）、id 校验
│   ├── dom.js              ← el() 建节点、加载中/出错提示
│   ├── progress.js         ← 学习记录读写（localStorage 封装，纯逻辑）
│   ├── timeline.js         ← 句子时间轴、当前句查找、时间格式化（纯逻辑）
│   ├── text.js             ← 句中短语切分（纯逻辑）
│   ├── player.js           ← AudioController：单句播放、全文播放
│   ├── playbar.js          ← 播放条 UI、高亮、自动滚动
│   ├── vocab.js            ← 生词卡片（课程页与生词本共用）
│   ├── home.js             ← 首页
│   ├── lesson.js           ← 课程页
│   └── wordbook.js         ← 生词本
├── tests/                  ← node --test 单元测试
├── output/                 ← 已有，原样发布
├── content/  prompts/  pipeline.py   ← 已有，不改
├── publish.sh              ← 生成 + 预览 + 提交 + 推送
└── .gitignore              ← models/、.DS_Store、__pycache__/ 等
```

网站文件放在仓库根目录，GitHub Pages 可直接访问 `output/`，不复制数据。所有路径用相对路径，以便部署在 `https://<用户名>.github.io/<仓库名>/` 子路径下。

`progress.js`、`timeline.js`、`text.js` 是不依赖 DOM 的纯逻辑，`player.js` 只依赖一个 audio 元素，以 ES module 导出，供浏览器和 `node --test` 共用。

## 页面

### 首页 `index.html`

- 顶部大卡片：最新一课（"今天"）——日期、话题、等级、中英标题、中文摘要、时长
- 往期列表（日期倒序）：日期、话题、等级、中英标题、时长；已完成的显示 ✓ 和测验得分
- "我的生词本（N）"入口

### 课程页 `lesson.html?id=…`

从上到下：

1. 标题（英文大字 + 中文）、等级 / 话题 / 字数 / 阅读分钟数
2. AI 生成提示：显示 `ai_notice` 原文
3. 正文：按段落，每句为可点击单元；句中 `phrases[].text` 加下划线
4. 词汇表：每个词一张卡片（单词、音标、词性、释义、搭配、例句、☆收藏）
5. 测验：选择题
6. "标记完成"按钮
7. 底部固定播放条：▶/⏸、进度条（可拖动）、当前时间/总时长、语速（0.75 / 1 / 1.25）、"中文"开关

`id` 不存在或格式不对：显示"找不到这一课"并给返回首页链接。

### 生词本 `wordbook.html`

列出所有收藏的词（按收藏时间倒序），每项显示单词、音标、释义、例句，以及来源课程（可点回该课）；可取消收藏。

## 交互

### 音频

- **点句**：`currentTime = sentence.audio.start` 并播放，到 `sentence.audio.end` 自动暂停（单句模式）。点同一句重播。播放期间用 `requestAnimationFrame` 检查时间，保证停得准。音频元数据还没加载时，等 `loadedmetadata` 后再跳转。
- **播放条 ▶**：从当前位置连续播放到结尾（全文模式），不在句尾停。
- 单句模式中点 ▶ 切换为全文模式继续播放。
- 没有 `audio` 字段的句子：正常显示，不可点播（无指针样式）。

### 跟读高亮

- 播放中根据 `currentTime` 找到 `start <= t < end` 的句子并高亮；句间停顿时保持上一句高亮。
- 当前句变化时平滑滚动到屏幕中部；用户手动滚动（touch/wheel）后 3 秒内不自动滚动。

### 中文显隐

- 默认隐藏中文；播放条"中文"开关控制全部句子中文的显示，偏好存 `localStorage`。
- 中文隐藏时，长按（≥500ms）某句，只切换该句中文的显示。长按不触发播放。（不用双击：双击会先触发两次单击，导致句子被播放。）

### 短语释义

- 点下划线短语：底部弹出卡片，显示短语、词性、释义、讲解（`note`）；点卡片外或 ✕ 关闭。
- 点短语不触发句子播放。
- 短语匹配：在句子英文中做不区分大小写的首次匹配；匹配不到的短语不标注（数据仍保留，不报错）。

### 测验

- 点选项后立即锁定该题：正确选项标绿，选错的标红，显示 `explanation`。
- 全部答完显示"得分 X / N"，并自动标记本课完成。

### 学习记录（localStorage）

键名统一加前缀 `ed:`，数据结构：

```jsonc
// ed:progress
{ "2026-12-16": { "done": true, "score": 4, "total": 5, "answers": [1,0,2,1,3], "doneAt": "2026-12-16T21:03:00" } }
// ed:words
[ { "word": "purchase", "lessonId": "2026-12-16", "savedAt": "..." , "entry": { /* vocabulary 原对象 */ } } ]
// ed:prefs
{ "showZh": false, "rate": 1 }
```

- 再次打开已答过的课，测验恢复已答状态。
- 手动"标记完成"：只设 `done: true`，不影响得分；完成后按钮变为"已完成（点击撤销）"。
- 收藏以 `word + lessonId` 去重。
- `localStorage` 不可用或 JSON 损坏：读取返回默认空值，写入失败静默忽略，页面功能不受影响。

## 数据读取

- `fetch` 使用 `cache: "no-cache"`，保证手机能看到新发布的课。
- 读取失败：在页面对应位置显示"加载失败，点击重试"，不白屏。
- 只读现有字段，不修改 `pipeline.py` 的输出格式。

## 样式

- 手机优先，正文最大宽度约 680px 居中，正文字号 18px、行高 1.7。
- 跟随系统深色模式（`prefers-color-scheme`）。
- 底部播放条避开 iPhone 底部安全区（`env(safe-area-inset-bottom)`），页面底部留出同等空白。
- 触控目标不小于 44px。

## 发布

### 一次性准备

1. 在 `english-daily/` 中 `git init`，添加 `.gitignore`（含 `models/`、`.venv/`）。
2. 用户在 GitHub 新建公开仓库并提供地址；添加 remote 后首次推送（推送前征得用户同意）。
3. 用户在仓库 Settings → Pages 选择 "Deploy from branch: main / (root)"。
4. 加一个空的 `.nojekyll` 文件，让 GitHub Pages 原样发布所有文件。

### `publish.sh`

```bash
./publish.sh                 # 生成今天的课 → 合成音频 → 本地预览 → 确认 → commit + push
./publish.sh --no-generate   # 跳过生成，只对已有的 content/ 重新 build（今天的）再发布
./publish.sh --level B1 --voice uk   # --level/--topic/--model 传给 generate，--voice/--speed/--no-audio-notice 传给 build
```

流程：

0. 检查已设置 git 远程仓库 `origin`，没有就退出。Python 优先用 `.venv/bin/python`。
1. 若 `content/<今天>.json` 不存在且未加 `--no-generate`：`python pipeline.py generate …`
2. `python pipeline.py build content/<今天>.json …`
3. 在本机起 `python3 -m http.server 8000`，打印 `http://localhost:8000/lesson.html?id=<今天>`，等待用户回车确认（输入 n 取消，取消时停止预览服务器、不提交）
4. 停止预览服务器，`git add output content`，`git commit -m "lesson <今天>"`，`git push`
5. 打印网站地址

`set -euo pipefail`，任一步失败立即退出，不推送。工作区没有变化时跳过 commit。

### 容量

每课音频约 1.7 MB；GitHub 仓库建议 1 GB 以内，约可用 1.5 年。届时再考虑迁移旧音频，现在不处理。

## 测试

- `node --test tests/`：覆盖当前句查找（边界：句间停顿、开头前、结尾后）、学习记录读写（正常、损坏 JSON、不可用 storage、收藏去重）、短语匹配。不安装任何 npm 依赖。
- 浏览器手动验证（手机尺寸 375×812）：首页列表与 ✓、点句播放与停止、全文播放、高亮与自动滚动、中文开关与单句显示、短语卡片、测验与得分恢复、生词本收藏/取消、加载失败重试。
- 上线后用户在手机上打开实际验证。

## 合规

页面显示 `ai_notice`；音频开头的 AI 播报由 `pipeline.py` 负责，保持默认开启。
