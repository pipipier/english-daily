# 每日新闻速览：每天一篇

每天生成一篇英文新闻阅读，带全文朗读音频，网站上只放这一类内容。
定时任务和手动生成都按这份说明做。定时任务在这台 Mac 上运行（音频要用本机的语音模型和 ffmpeg）。

## 1. 找新闻

- 搜索过去 24–48 小时里科技、AI、金融和经济领域最值得关注的 3–5 件事。
- 优先选影响面大、之后还会有后续的事：重要的产品或模型发布、监管和政策变化、央行利率、大公司财报和市场大幅波动。
- 不选八卦、花边、单纯的股价涨跌和没有出处的传言。
- 每件事至少找两个可靠来源，互相核对时间、数字和人名。只有一个来源、或者来源之间说法不一致的，不写。
- 不要和最近几天的新闻速览重复，可以查 `output/index.json` 里已有的新闻标题。如果某件事有了新进展，写新进展。

## 2. 写文章

- 英文，CEFR B1 水平，260–350 词，4–6 段。
- B1 的写法：句子短而清楚，大多不超过 18 个词，一句只讲一件事；用常见词、常见短语动词和简单连接词（because、so、but、although）；少用长从句、抽象名词和被动语态。
- 绕不开的专业词（如 inflation、regulator）可以用，但第一次出现时用简单英文顺带解释一下。数字只留最关键的。
- 2026-12-23 及以前的新闻是 B2，只能参考它们的 JSON 结构，不要模仿语言难度。
- 标题要说清楚今天最重要的事，不要用「Today's News」这类空泛标题。
- 第一段用一两句话概括今天最值得关注的是什么；中间每段讲一件事：发生了什么、为什么重要；最后一段写「接下来要关注什么」，比如即将公布的数据或决定。
- 用自己的话概括和改写，不要照搬或逐句改写原报道，也不要引用超过一句的原话。
- 只写来源里确实有的事实和数字，不加推测。不给投资建议。
- 可以出现真实的公司和人名（这是新闻），但只陈述事实，不评价、不站队。

## 3. 做成课程原稿

保存为 `content/<日期>-news.json`（如 `content/2026-12-18-news.json`），结构和其他课程一样（见 `prompts/article_prompt.md` 的「Breakdown requirements」和「Output」），另外：

- `"topic": "News brief"`，`"category": "news"`，`"level": "B1"`。
- 每一句都要有 `zh`（自然的中文翻译）和 `phrases`（2–8 个 B1 学习者可能不会的重点词句，带 `pos`、`meaning`，必要时加 `note`）。
- `vocabulary` 10–14 个，`quiz` 5 道题，`summary_en` 一两句英文概括；测验题、例句和概括也用 B1 难度。
- `sources`：列出用到的每一篇报道，`[{"title": "媒体名: 报道标题", "url": "https://...", "date": "YYYY-MM-DD"}]`。

## 4. 生成并发布

```bash
.venv/bin/python pipeline.py validate content/<日期>-news.json
.venv/bin/python pipeline.py build content/<日期>-news.json
```

`build` 会合成朗读音频（约 30 秒），写出 `output/<日期>-news/article.json` 和 `audio.mp3`，并更新 `output/index.json`。

检查没有报错后，只提交这一篇的文件：

```bash
git add content/<日期>-news.json output/<日期>-news output/index.json
git commit -m "Add <日期> news brief"
git push
```

当天的新闻已经存在（`content/<日期>-news.json`）时什么都不做。不要运行 `publish.sh`：它会停下来等人按回车确认。
只提交上面这几个文件，工作区里别的改动不要动、不要提交。
