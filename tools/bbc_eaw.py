#!/usr/bin/env python3
"""把 BBC Learning English《English at Work》做成本地课程（只供自己学习，不要发布）。

音频：BBC 官方播客《Learning English Stories》提供下载的 mp3。
文字：BBC 课程网页上的 Transcript。
时间轴：用 faster-whisper 识别音频里每个词的时间，再和 Transcript 对齐到句子。

输出到桌面版的本地课程库（默认 ~/Library/Application Support/English Daily/library）：
    <库>/index.json
    <库>/<课程 id>/article.json
    <库>/<课程 id>/audio.mp3

用法：
    .venv-bbc/bin/python tools/bbc_eaw.py 1          # 只做第 1 集
    .venv-bbc/bin/python tools/bbc_eaw.py 1-10 12    # 第 1–10 集和第 12 集
    .venv-bbc/bin/python tools/bbc_eaw.py all        # 官方有下载的全部
"""
from __future__ import annotations

import argparse
import datetime as dt
import difflib
import email.utils
import html
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

FEED = "https://podcasts.files.bbci.co.uk/p02pc9s1.rss"
SERIES = "https://www.bbc.co.uk/learningenglish/features/english-at-work"
PAGE = "https://www.bbc.co.uk/learningenglish/english/features/english-at-work/"
LIBRARY = Path.home() / "Library/Application Support/English Daily/library"
CACHE = Path(__file__).resolve().parent.parent / ".cache-bbc"
GAP = 6.0  # 识别结果里超过这么多秒没有词，就把这一截单独再识别一遍
LEAD_IN, LEAD_OUT = 0.4, 0.8  # 裁剪时在第一句前、最后一句后各留多少秒
UA = {"User-Agent": "Mozilla/5.0 (Macintosh) personal-study-script"}


def log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def fetch(url: str, cache_name: str | None = None, binary: bool = False):
    """下载；给了 cache_name 就缓存在 .cache-bbc/，重跑时不再请求 BBC。"""
    path = CACHE / cache_name if cache_name else None
    if path and path.exists():
        data = path.read_bytes()
    else:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
            data = r.read()
        if path:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    return data if binary else data.decode("utf-8", errors="replace")


# ---------- 官方播客：每集的 mp3 ----------
def feed_episodes() -> dict[int, dict]:
    xml = fetch(FEED, "feed.xml")
    out = {}
    for item in re.findall(r"<item>(.*?)</item>", xml, re.S):
        title = html.unescape(re.search(r"<title>(.*?)</title>", item, re.S).group(1).strip())
        m = re.match(r"English at Work:\s*Episode\s*(\d+):\s*(.+)", title, re.I)
        enclosure = re.search(r'<enclosure[^>]*url="([^"]+)"', item)
        if not m or not enclosure:
            continue
        pub = re.search(r"<pubDate>(.*?)</pubDate>", item)
        desc = re.search(r"<description>(.*?)</description>", item, re.S)
        out[int(m.group(1))] = {
            "title": m.group(2).strip(),
            "mp3": html.unescape(enclosure.group(1)),
            "date": email.utils.parsedate_to_datetime(pub.group(1)).date() if pub else dt.date(2017, 1, 1),
            "summary": clean(re.sub(r"<!\[CDATA\[|\]\]>", "", desc.group(1))) if desc else "",
        }
    return out


# ---------- 课程网页：Transcript ----------
def page_slugs() -> dict[int, str]:
    page = fetch(SERIES, "series.html")
    out = {}
    for slug in re.findall(r"english-at-work/(\d+-[a-z0-9-]+)", page):
        out.setdefault(int(slug.split("-")[0]), slug)
    return out


def clean(text: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    return re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()


# 说话人标签的两种写法：<strong>Anna<br /></strong>…… 和 <strong>Anna</strong>: ……
SPEAKER_LABEL = re.compile(r"<strong>\s*([^<]{1,40}?)\s*(?:<br\s*/?>\s*</strong>|:?\s*</strong>\s*(?::|<br\s*/?>))")


def transcript(slug: str) -> list[tuple[str, str]]:
    """返回 [(说话人, 这段话)]。网页上每段是 <p><strong>说话人</strong>文字</p>。"""
    page = fetch(PAGE + slug, f"pages/{slug}.html")
    start = re.search(r"<h3>\s*Transcript\s*</h3>", page)
    if not start:
        raise SystemExit(f"{slug}: 网页上没有找到 Transcript")
    body = page[start.end():]
    # 到下一个小标题或正文结束为止
    stop = re.search(r"<h[23][ >]|<div class=\"widget-container", body)
    body = body[: stop.start()] if stop else body
    turns: list[tuple[str, str]] = []
    pending = ""
    for para in re.findall(r"<p[^>]*>(.*?)</p>", body, re.S):
        # 一段里可能有好几个人说话；说话人标签之外的粗体是旁白强调的例句，不是说话人
        # 有的页面用一串 &nbsp; 对齐名字，有的把 “Mr S” 拆成两个粗体
        para = re.sub(r"</strong>\s*<strong>", " ", para.replace("&nbsp;", " ").replace("\xa0", " "))
        para = re.sub(r"</?span[^>]*>", "", para)
        # 段首的 <strong>Paul</strong>Our…… 也是说话人（名字后面没有换行和冒号）
        para = re.sub(r"^\s*<strong>\s*([A-Z][\w.&/ ]{0,24}?)\s*</strong>(?=\s*[^\s<:])", r"<strong>\1<br /></strong>", para)
        # 名字单独占一段、台词在下一段
        alone = re.fullmatch(r"\s*<strong>\s*([^<]{1,40}?)\s*:?\s*</strong>\s*", para)
        if alone:
            pending = clean(alone.group(1))
            continue
        pieces = SPEAKER_LABEL.split(para)
        chunks = [("", pieces[0])] + [(clean(pieces[i]), pieces[i + 1]) for i in range(1, len(pieces), 2)]
        for speaker, raw in chunks:
            text = clean(raw).lstrip(":").strip()
            if not text:
                continue
            if not speaker and pending:
                speaker = pending
            elif not speaker and turns:  # 没写说话人：接着上一个人说
                speaker = turns[-1][0]
            pending = ""
            turns.append((speaker, text))
    return turns


ABBREVIATIONS = r"(?<!\bMr)(?<!\bMrs)(?<!\bMs)(?<!\bDr)(?<!\bSt)"


def sentences(text: str) -> list[str]:
    parts = re.split(ABBREVIATIONS + r"(?<=[.!?…])[\"'’”)]*\s+(?=[\"'‘“(]?[A-Z])", text)
    return [p.strip() for p in parts if p.strip()]


# ---------- 对齐 ----------
def norm(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower().replace("’", "'").replace("'", ""))


_MODELS: dict = {}


def _transcribe(audio: Path, model_name: str, start: float = 0.0, length: float | None = None) -> list[tuple[str, float, float]]:
    """识别整段或其中一截，返回 (词, 开始, 结束)，时间按整段音频算。"""
    from faster_whisper import WhisperModel  # 只在真的要识别时才加载
    import numpy as np

    if model_name not in _MODELS:
        _MODELS[model_name] = WhisperModel(model_name, device="cpu", compute_type="int8")
    # 自己用 ffmpeg 解码成 16 kHz 单声道，不依赖 faster-whisper 自带的解码库
    cut = ["-ss", f"{start:.3f}"] + (["-t", f"{length:.3f}"] if length else [])
    pcm = subprocess.run(["ffmpeg", "-v", "error", *cut, "-i", str(audio), "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                         capture_output=True, check=True).stdout
    segments, _ = _MODELS[model_name].transcribe(np.frombuffer(pcm, dtype=np.float32), language="en", word_timestamps=True,
                                                 vad_filter=False, condition_on_previous_text=False)
    return [(w.word.strip(), round(w.start + start, 3), round(w.end + start, 3)) for seg in segments for w in seg.words]


def recognise(audio: Path, model_name: str) -> list[tuple[str, float, float]]:
    filled = audio.with_suffix(f".{model_name}.filled.json")
    if filled.exists():
        return [tuple(w) for w in json.loads(filled.read_text())]
    cache = audio.with_suffix(f".{model_name}.words.json")
    if cache.exists():
        words = [tuple(w) for w in json.loads(cache.read_text())]
    else:
        words = _transcribe(audio, model_name)
        cache.write_text(json.dumps(words))

    # 片头广告、音乐后面，Whisper 有时会整段跳过（一跳就是二三十秒）：把空档单独再识别一遍
    # 空档前最后一个词的结束时间常被拖到空档末尾，所以一个词最多按 1.5 秒算
    edges = [0.0] + [t for w in words for t in (w[1], min(w[2], w[1] + 1.5))] + [audio_duration(audio)]
    extra = []
    for i in range(0, len(edges), 2):
        gap_start, gap_end = edges[i], edges[i + 1]
        if gap_end - gap_start >= GAP:
            # 起点差零点几秒，结果可能从一个词变成几十个词：多试几个起点，取词最多的
            best: list = []
            for shift in (-0.3, 0.5, -1.0):
                start = max(0.0, gap_start + shift)
                got = [w for w in _transcribe(audio, model_name, start, gap_end + 0.3 - start)
                       if w[1] >= gap_start - 0.05 and w[2] <= gap_end + 0.05]
                best = max(best, got, key=len)
                if len(best) >= gap_end - gap_start:  # 一秒一个词以上，够了
                    break
            extra += best
    words = [(w[0], w[1], min(w[2], w[1] + 1.5)) for w in words]
    words = sorted(words + extra, key=lambda w: w[1])
    filled.write_text(json.dumps(words))
    return words


def align(sents: list[str], words: list[tuple[str, float, float]], duration: float) -> tuple[list[tuple[float, float] | None], float]:
    """给每句找起止时间。返回 (时间列表, 匹配上的词占比)。"""
    ref: list[tuple[str, int]] = []  # (规范化的词, 属于第几句)
    for i, s in enumerate(sents):
        ref += [(n, i) for n in map(norm, s.split()) if n]
    words = after_intro(words)
    hyp = [(norm(w), start, end) for w, start, end in words if norm(w)]
    matcher = difflib.SequenceMatcher(None, [r[0] for r in ref], [h[0] for h in hyp], autojunk=False)
    found: list[list[tuple[float, float]]] = [[] for _ in sents]
    matched = 0
    for a, b, size in matcher.get_matching_blocks():
        for k in range(size):
            found[ref[a + k][1]].append(hyp[b + k][1:])
            matched += 1
    spans: list[list[float] | None] = []
    for hits in found:
        if not hits:
            spans.append(None)
            continue
        # 偶尔有个别词被对到很远的地方（比如片头广告里也有 this）：只留中位数附近的
        mid = sorted(h[0] for h in hits)[len(hits) // 2]
        near = [h for h in hits if abs(h[0] - mid) <= 20] or hits
        spans.append([min(h[0] for h in near), max(h[1] for h in near)])
    first = next((i for i, x in enumerate(spans) if x), None)
    last = next((i for i in range(len(spans) - 1, -1, -1) if spans[i]), None)
    if first is None:
        raise ValueError("音频和文字完全对不上")
    # 中间一个词都没对上的句子（多半只有拟声词）：夹在前后两句之间
    for i in range(first, last + 1):
        if spans[i] is None:
            prev_end = next(spans[j][1] for j in range(i - 1, -1, -1) if spans[j])
            next_start = next(spans[j][0] for j in range(i + 1, len(spans)) if spans[j])
            spans[i] = [prev_end, max(prev_end, next_start)]
    # 开头几句如果和后面隔了十几秒，多半是对到广告里去了：当作这段录音里没有
    for i in range(min(first + 3, last), first, -1):
        if spans[i][0] - spans[i - 1][1] > 15:
            for k in range(first, i):
                spans[k], found[k] = None, []
            first = i
            break
    # 夹缝太小（前后两句紧挨着）时，和后面那句按字数分它的时间，免得变成零长度
    i = first
    while i <= last:
        if found[i] or spans[i][1] - spans[i][0] >= 0.3:
            i += 1
            continue
        j = i
        while j <= last and not found[j]:
            j += 1
        if j > last:
            break
        lo, hi = spans[i][0], spans[j][1]
        weights = [max(1, len(sents[k])) for k in range(i, j + 1)]
        t = lo
        for k, wt in zip(range(i, j + 1), weights):
            share = (hi - lo) * wt / sum(weights)
            spans[k] = [t, t + share]
            t += share
        i = j + 1
    # 起点不能倒退，也不能和下一句重叠；开头结尾没对上的句子（这段录音里没有）保持 None
    out: list[tuple[float, float] | None] = []
    floor = 0.0
    for i, span in enumerate(spans):
        if span is None:
            out.append(None)
            continue
        start = max(span[0], floor)
        next_start = spans[i + 1][0] if i + 1 <= last else duration
        end = max(start, min(span[1], max(next_start, start)))
        floor = start
        out.append((round(start, 3), round(end, 3)))
    return out, matched / max(1, len(ref))


def after_intro(words: list[tuple[str, float, float]]) -> list[tuple[str, float, float]]:
    """去掉播客片头：广告，然后是 “This is a download from BBC Learning English. To find out more, visit our website.”"""
    plain = [norm(w[0]) for w in words]
    for i in range(len(plain) - 2):
        if words[i][1] > 150:
            break
        if plain[i:i + 3] == ["visit", "our", "website"]:
            return words[i + 3:]
    return words


def audio_duration(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout
    return round(float(out), 3)


# ---------- 生成一集 ----------
def build(number: int, ep: dict, slug: str, library: Path, model_name: str) -> dict:
    lesson_id = f"{ep['date'].isoformat()}-eaw{number:02d}"
    out_dir = library / lesson_id
    out_dir.mkdir(parents=True, exist_ok=True)
    # source.mp3 是 BBC 的原始文件（带播客片头片尾）；audio.mp3 是裁掉头尾后给播放器用的
    source = out_dir / "source.mp3"
    audio = out_dir / "audio.mp3"
    if not source.exists():
        if audio.exists():  # 早先的版本把原始文件直接存成了 audio.mp3
            audio.rename(source)
            for cache in out_dir.glob("audio.*.words.json"):
                cache.rename(out_dir / cache.name.replace("audio.", "source.", 1))
        else:
            log(f"  下载音频 …")
            source.write_bytes(fetch(ep["mp3"], binary=True))

    turns = transcript(slug)
    flat = [s for _, text in turns for s in sentences(text)]
    log(f"  识别并对齐 {len(flat)} 句 …")
    times, ratio = align(flat, recognise(source, model_name), audio_duration(source))

    # 裁掉片头片尾：从第一句前一点到最后一句后一点，时间轴跟着平移
    timed = [t for t in times if t]
    cut_start = max(0.0, timed[0][0] - LEAD_IN)
    cut_end = min(audio_duration(source), timed[-1][1] + LEAD_OUT)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-ss", f"{cut_start:.3f}", "-to", f"{cut_end:.3f}",
                    "-c:a", "libmp3lame", "-q:a", "4", str(audio)], check=True)
    times = [(round(t[0] - cut_start, 3), round(t[1] - cut_start, 3)) if t else None for t in times]
    duration = audio_duration(audio)

    # 重新生成时保留已经做好的翻译和标注（tools/bbc_annotate.py 写进去的）
    article_file = out_dir / "article.json"
    old = json.loads(article_file.read_text()) if article_file.exists() else {}
    old_sents = {s["en"]: s for p in old.get("paragraphs", []) for s in p["sentences"]}

    paragraphs, k = [], 0
    for pi, (speaker, text) in enumerate(turns, 1):
        sents = []
        for si, s in enumerate(sentences(text), 1):
            t = times[k]
            k += 1
            kept = old_sents.get(s, {})
            # 这段录音里没有的句子（常见于开头的旁白）不带 audio：照常显示，只是不能点播
            sents.append({"id": f"p{pi}s{si}", "en": s, "zh": kept.get("zh", ""), "phrases": kept.get("phrases", [])}
                         | ({"audio": {"start": t[0], "end": t[1]}} if t else {}))
        paragraphs.append({"id": f"p{pi}", "speaker": speaker, "sentences": sents})

    words = sum(len(s.split()) for s in flat)
    article = {
        "id": lesson_id,
        "date": ep["date"].isoformat(),
        "level": "B1",
        "topic": "English at Work",
        "category": "work",
        "title": {"en": f"English at Work {number}: {ep['title']}", "zh": old.get("title", {}).get("zh", "")},
        "summary_en": ep["summary"],
        "word_count": words,
        "reading_minutes": max(1, round(words / 150)),
        "ai_generated": False,
        "audio": {"file": "audio.mp3", "duration": duration, "accent": "UK"},
        "paragraphs": paragraphs,
        "vocabulary": old.get("vocabulary", []),
        "quiz": [],
        "sources": [{"title": "BBC Learning English – English at Work", "url": PAGE + slug}],
        "episode": number,
        "alignment": round(ratio, 3),
    }
    article_file.write_text(json.dumps(article, ensure_ascii=False, indent=1))
    log(f"  完成：{lesson_id}，{duration:.0f} 秒，词匹配率 {ratio:.0%}")
    return article


def update_index(library: Path) -> None:
    """写 index.json：单篇课程在前，连续剧按集数在后。"""
    lessons = []
    for path in sorted(library.glob("*/article.json")):
        a = json.loads(path.read_text())
        lessons.append({k: a.get(k) for k in ("id", "date", "level", "topic", "category", "title", "summary_en",
                                               "word_count", "reading_minutes", "episode")}
                       | {"duration": a.get("audio", {}).get("duration")})
    # 没有集数的（其它来源的单篇）按日期新的在前，排在最上面；连续剧按集数排在后面
    singles = sorted((l for l in lessons if l["episode"] is None), key=lambda l: l["id"], reverse=True)
    lessons = singles + sorted((l for l in lessons if l["episode"] is not None), key=lambda l: (l["episode"], l["id"]))
    (library / "index.json").write_text(json.dumps(
        {"updated": dt.datetime.now().isoformat(timespec="seconds"), "lessons": lessons}, ensure_ascii=False, indent=1))


def parse_numbers(args: list[str], available: list[int]) -> list[int]:
    if args == ["all"]:
        return available
    out: list[int] = []
    for a in args:
        lo, _, hi = a.partition("-")
        out += range(int(lo), int(hi or lo) + 1)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("episodes", nargs="+", help="集数：3、1-10 或 all")
    ap.add_argument("--library", type=Path, default=LIBRARY, help="本地课程库目录")
    ap.add_argument("--model", default="small.en", help="faster-whisper 模型（默认 small.en）")
    args = ap.parse_args()

    feed, slugs = feed_episodes(), page_slugs()
    available = sorted(set(feed) & set(slugs))
    failed = []
    for n in parse_numbers(args.episodes, available):
        if n not in feed:
            log(f"第 {n} 集：官方播客里没有可下载的音频，跳过")
            continue
        if n not in slugs:
            log(f"第 {n} 集：没找到课程网页，跳过")
            continue
        log(f"第 {n} 集：{feed[n]['title']}")
        try:
            build(n, feed[n], slugs[n], args.library, args.model)
            update_index(args.library)
        except Exception as err:  # 一集出错不影响其它集
            log(f"  失败：{err}")
            failed.append(n)
    update_index(args.library)
    log(f"课程库：{args.library}" + (f"；失败的集数：{failed}" if failed else ""))


if __name__ == "__main__":
    main()
