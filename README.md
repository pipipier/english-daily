# English Daily：内容生产脚本

每天生成一篇英语阅读课，输出小程序可以直接读取的 JSON 和 mp3。

```
content/2026-12-15.json        ← 课程原稿（LLM 生成，或人工编写/修改）
        │  pipeline.py build
        ▼
output/2026-12-15/article.json ← 小程序读取的完整课程
output/2026-12-15/audio.mp3    ← 全文朗读，每句都有起止时间
output/index.json              ← 往期列表（最新在前）
```

## 安装

```bash
pip install -r requirements.txt     # 另需安装 ffmpeg
```

第一次运行 `build` 时，会自动从 GitHub 下载 Kokoro 语音模型（约 340 MB），保存到 `models/`。

## 用法

```bash
# 1. 用 Claude 生成当天的课程原稿（需要 ANTHROPIC_API_KEY）
export ANTHROPIC_API_KEY=sk-...
python pipeline.py generate --level B2            # 主题按日期轮换，也可以用 --topic "Food" 指定

# 2. 人工检查/修改 content/<日期>.json 后，合成音频并输出
python pipeline.py build content/2026-12-15.json --voice us

# 一步完成（适合每天定时运行）
python pipeline.py daily --level B2 --voice us

# 只校验原稿
python pipeline.py validate content/2026-12-15.json
```

常用参数：
- `--level`：A2 / B1 / B2 / C1（不同等级有各自的字数和难度要求）
- `--voice`：us（美音女声，默认）/ us-male / uk / uk-male
- `--speed`：语速，默认 0.9（比正常稍慢）
- `--audio-notice`：在音频开头播报 AI 生成提示（默认不播报，见下文合规说明）
- `--model`：生成文章用的模型，默认 `claude-sonnet-5-5`，也可以用环境变量 `ENGLISH_DAILY_MODEL` 设置

## article.json 结构（给小程序用）

```jsonc
{
  "id": "2026-12-15", "level": "B2", "topic": "Psychology",
  "title": {"en": "...", "zh": "..."},
  "summary_en": "...", "word_count": 389, "reading_minutes": 3,
  "ai_generated": true, "ai_notice": "本文及音频由人工智能生成……",
  "audio": {"file": "audio.mp3", "duration": 154.3, "accent": "US",
            "title": {"start": 3.27, "end": 5.02}},
  "paragraphs": [
    {"id": "p1", "sentences": [
      {"id": "p1s1", "en": "...", "zh": "...",
       "audio": {"start": 6.2, "end": 9.8},          // 点句播放：seek(start)，到 end 时暂停
       "phrases": [{"text": "avoid doing", "pos": "v.", "meaning": "避免做某事", "note": "..."}]}
    ]}
  ],
  "vocabulary": [{"word": "...", "ipa": "...", "pos": "...", "meaning": "...", "collocation": "...", "example": "..."}],
  "quiz": [{"question": "...", "options": ["..."], "answer": 1, "explanation": "..."}]
}
```

小程序里的用法：
- **点句播放**：`InnerAudioContext.seek(sentence.audio.start)`，在 `onTimeUpdate` 里判断，播到 `end` 时暂停。
- **跟读高亮**：播放时根据 `currentTime` 找到当前句子并高亮。
- **点词释义**：用户点到的词如果落在当前句子的 `phrases[].text` 里，就显示这个词在这句中的意思。

## 合规说明

- **AI 标识**：`article.json` 里带有 `ai_notice`，请在页面上显示出来；音频开头默认**不**播报 AI 提示，需要时用 `--audio-notice` 打开。《人工智能生成合成内容标识办法》对音频也有标识要求，面向公众发布前请自行确认是否需要打开。
- **原创内容**：提示词要求文章必须原创，不编造具体的研究、机构或人名。上线前仍建议人工通读一遍，尤其要检查翻译和"事实性"表述。
- **语音模型**：Kokoro 是开源模型。商用前请确认它的许可证条款。

## 网站

仓库根目录就是一个静态网站（`index.html` / `lesson.html` / `wordbook.html` + `assets/`），直接读取 `output/` 里的课程，用 GitHub Pages 免费托管，手机打开即可学习：点句播放、键盘快捷键（← 上一句，→ 下一句，空格重听；Shift+←/→ 换上一篇、下一篇）、跟读高亮、中文显隐、短语释义、词汇收藏、测验。学习记录只保存在当前浏览器里。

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
python3 serve.py              # 然后打开 http://localhost:8000/（支持音频拖动，python -m http.server 不支持）
npm test                          # 纯逻辑单元测试（只需要 Node，不用安装依赖）
```

每课音频约 1.7 MB，GitHub 仓库建议控制在 1 GB 以内（约 1.5 年的量）。

## 每天自动运行

用 cron 或任何定时任务运行 `python pipeline.py daily`，再把 `output/` 同步到微信云开发的云存储（或 CDN）即可。
