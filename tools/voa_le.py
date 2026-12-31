#!/usr/bin/env python3
"""把 VOA Learning English 的文章做成本地课程（音频 + 逐句时间轴）。

    .venv-bbc/bin/python tools/voa_le.py https://learningenglish.voanews.com/a/<slug>/<id>.html [更多链接…]
    .venv-bbc/bin/python tools/voa_le.py --zone 1579 --count 3      # 某个栏目最新的几篇
    .venv-bbc/bin/python tools/voa_le.py --course 1 --lessons 1-5   # Let's Learn English 对话课，1 = 入门，2 = 初级

音频用文章页上官方给的下载链接；文字用文章正文。翻译和短语之后用 tools/bbc_annotate.py 加：
    tools/bbc_annotate.py export voa7998765 > work/voa7998765.in.json
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bbc_eaw import (LEAD_IN, LEAD_OUT, LIBRARY, align, audio_duration, fetch, log, parse_numbers,  # noqa: E402
                     recognise, update_index)

SITE = "https://learningenglish.voanews.com"
# Let's Learn English 两级的目录页
COURSES = {1: {"page": "/p/5644.html", "level": "A1", "category": "starter"},
           2: {"page": "/p/6765.html", "level": "A2", "category": "elementary"}}


# 句末标点（后面可带右引号）+ 空格 + 大写开头；Dr. / U.S. 这类缩写后面不断
SENTENCE_END = re.compile(r"""(?:(?<=[.!?…])|(?<=[.!?…]["”’')]))(?<!\bDr\.)(?<!\bProf\.)(?<!\bMr\.)(?<!\bMrs\.)(?<!\bMs\.)(?<!\bSt\.)(?<!\bU\.S\.)\s+(?=["“‘(]?[A-Z])""")


def sentences(text: str) -> list[str]:
    return [x.strip() for x in SENTENCE_END.split(text) if x.strip()]


def text_of(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", fragment))).strip()


def zone_articles(zone: str, count: int) -> list[str]:
    page = fetch(f"{SITE}/z/{zone}")
    seen = list(dict.fromkeys(re.findall(r'href="(/a/[^"]+/\d+\.html)"', page)))
    return [SITE + a for a in seen[:count]]


def course_lessons(course: int) -> dict[int, str]:
    """{课号: 链接}。复习课和教案不算；课号从链接里取，个别没写课号的跳过。"""
    found = {}
    for path in re.findall(r'href="(?:https://learningenglish\.voanews\.com)?(/a/[^"]+/\d+\.html)"', fetch(SITE + COURSES[course]["page"])):
        m = re.search(r"lesson-?(\d+|one)\b", path)
        if m and not re.search(r"review|plan", path):
            found.setdefault(1 if m.group(1) == "one" else int(m.group(1)), SITE + path)
    return found


SPEAKER = re.compile(r"(?!Number \d)([A-Z][\w’']*\.?(?: (?:&|and|in audience|guard|[A-Z0-9][\w’']*\.?)){0,4}):\s*")
NOT_SPOKEN = re.compile(r"\([^)]*\)|\*+$")  # 舞台说明、脚注记号


def speaker_name(name: str) -> str:
    """统一人名写法：全大写改成首字母大写，缩写和笔误补全。"""
    if re.fullmatch(r"Pr?of(essor)?\.? Bot( VO)?", name, re.I):
        return "Professor Bot"
    name = {"FF H": "Firefighter Hatcher", "FF J": "Firefighter Jones"}.get(name, name)
    return name.title() if name.isupper() else name


def dialogue(page: str) -> list[tuple[str, str]]:
    """对话课正文：[(说话人, 台词)]，在最后一个播放器和测验之间。"""
    body = re.sub(r"<(script|style)[\s\S]*?</\1>", "", page[page.index('id="article-content"'):])
    lines = [text_of(x) for x in re.split(r"<br\s*/?>|</(?:p|div|h\d|li|tr)>", body)]
    lines = [re.sub(r"\s+", " ", x.replace("\u200b", "")).strip() for x in lines]
    # 正文从最后一个播放器后面开始；没有音频播放器的页面从“Conversation”标题后面开始
    lines = lines[max(i for i, x in enumerate(lines) if x in ("Pop-out player", "Conversation")) + 1:]
    end = next((i for i, x in enumerate(lines) if re.match(r"(Listening )?Quiz\b|Learn the alphabet|Start the Quiz", x)), len(lines))
    lines = [x for x in lines[:end] if x]
    # 课末没有标说话人的几行是视频的剧情简介，不念；教授讲解分成几行的要留下
    last = max(i for i, x in enumerate(lines) if SPEAKER.match(x))
    if speaker_name(SPEAKER.match(lines[last]).group(1)) != "Professor Bot":
        lines = lines[:last + 1]
    turns: list[tuple[str, str]] = []
    quoting = False  # 教授正在引用别人的台词：引完后没标名字的行还是教授说的
    for line in lines:
        if line.startswith("*"):  # 脚注
            continue
        line = re.sub(r"\s+", " ", NOT_SPOKEN.sub("", line)).strip()
        line = re.sub(r"^(Nurse|Pete) (?=(Well|Oh)\b)", r"\1: ", line)  # 网页上漏了冒号
        m = SPEAKER.match(line)
        name, text = (speaker_name(m.group(1)), line[m.end():]) if m else ("", line)
        # 没有句末标点又没标名字的行多半是单词表；教授分行讲解的整句要留下
        teaching = len(text.split()) >= 4 and turns and (quoting or turns[-1][0] == "Professor Bot")
        if name == "Music" or not text or (not m and not teaching and not re.search(r"[.!?…]", text)):
            continue
        if m:
            quoting = bool(turns) and name != "Professor Bot" == turns[-1][0] and turns[-1][1][-1] in ",:"
        elif quoting:
            name, m, quoting = "Professor Bot", True, False
        if turns and (not m or name == turns[-1][0]):  # 同一个人接着说，合成一段
            stop = "." if teaching and turns[-1][1][-1].isalpha() and text[0].isupper() else ""
            turns[-1] = (turns[-1][0], f"{turns[-1][1]}{stop} {text}")
        else:
            turns.append((name, text))
    return turns


def parse(url: str) -> dict:
    number = re.search(r"/(\d+)\.html", url).group(1)
    page = fetch(url, f"voa/{number}.html")
    title = text_of(re.search(r"<title>([^<]*)", page).group(1))
    date = re.search(r'<time[^>]*datetime="(\d{4}-\d\d-\d\d)', page)
    audio = re.search(r'https://[^"\']+?(?<!_hq)\.mp3(?=\?download=1)', page) or re.search(r'https://[^"\']+?\.mp3', page)
    if not audio:
        raise ValueError("这篇文章没有可下载的音频")
    body = page[page.index('id="article-content"'):]
    body = re.sub(r"<(script|style)[\s\S]*?</\1>", "", body)
    paragraphs = []
    for raw in re.findall(r"<p[^>]*>([\s\S]*?)</p>", body):
        t = text_of(raw)
        if not t or t.startswith("No media source"):
            continue
        if re.match(r"_{5,}", t) or t.startswith("Words in This Story"):  # 后面是词汇表和评论区
            break
        if re.search(r"(wrote|adapted|reported) (this|on this) (story|report)|for VOA Learning English\.?$", t):
            continue  # 署名行，录音里不念
        paragraphs.append(t)
    summary = re.search(r'<meta name="description" content="([^"]*)"', page)
    summary = html.unescape(summary.group(1)) if summary else ""
    if not summary or re.match(r"(This|In this|FILE|A|An) ?.{0,30}(image|photo|picture|illustration)", summary):
        summary = paragraphs[0]  # 有的页面把配图说明当成了简介
    return {"number": number, "url": url, "title": re.sub(r"\s*[-–|] VOA.*$", "", title), "mp3": audio.group(0),
            "date": date.group(1) if date else dt.date.today().isoformat(),
            "summary": summary, "paragraphs": [("", p) for p in paragraphs]}


def parse_course(url: str, course: int, lesson: int) -> dict:
    number = re.search(r"/(\d+)\.html", url).group(1)
    page = fetch(url, f"voa/{number}.html")
    title = re.sub(r"^Lesson \d+:\s*", "", text_of(re.search(r"<title>([^<]*)", page).group(1)))
    return {"url": url, "title": f"Lesson {lesson}: {title}", "summary": "", "paragraphs": dialogue(page),
            # 个别课没有单独的 mp3，用最小的那份视频，下面再取出音轨
            "mp3": (re.search(r'https://[^"\']+?(?<!_hq)\.mp3(?=\?download=1)', page)
                    or re.search(r'https://[^"\']+?_240p\.mp4', page)).group(0),
            "date": re.search(r'datetime="(\d{4}-\d\d-\d\d)', page).group(1),
            "id": f"lle{course}{lesson:02d}", "episode": lesson, "topic": f"Let’s Learn English {course}"} | COURSES[course]


def build(item: dict, library: Path, model_name: str) -> None:
    lesson_id = f"{item['date']}-{item.get('id') or 'voa' + item['number']}"
    log(f"{lesson_id}  {item['title']}")
    out_dir = library / lesson_id
    out_dir.mkdir(parents=True, exist_ok=True)
    source, audio = out_dir / "source.mp3", out_dir / "audio.mp3"
    if not source.exists():
        log("  下载音频 …")
        data = fetch(item["mp3"], binary=True)
        if item["mp3"].endswith(".mp3"):
            source.write_bytes(data)
        else:
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-vn", "-c:a", "libmp3lame", "-q:a", "2", str(source)],
                           input=data, check=True)

    flat = [s for _, p in item["paragraphs"] for s in sentences(p)]
    log(f"  识别并对齐 {len(flat)} 句 …")
    times, ratio = align(flat, recognise(source, model_name), audio_duration(source))
    if item.get("episode"):  # 对话课末尾没念出来的句子（例句、剧情简介）不要
        while flat and times[-1] is None:
            flat.pop(), times.pop()
    timed = [t for t in times if t]
    cut_start = max(0.0, timed[0][0] - LEAD_IN)
    cut_end = min(audio_duration(source), timed[-1][1] + LEAD_OUT)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-ss", f"{cut_start:.3f}", "-to", f"{cut_end:.3f}",
                    "-c:a", "libmp3lame", "-q:a", "4", str(audio)], check=True)
    times = [(round(t[0] - cut_start, 3), round(t[1] - cut_start, 3)) if t else None for t in times]

    article_file = out_dir / "article.json"
    old = json.loads(article_file.read_text()) if article_file.exists() else {}
    old_sents = {s["en"]: s for p in old.get("paragraphs", []) for s in p["sentences"]}
    paragraphs, k = [], 0
    for pi, (speaker, text) in enumerate(item["paragraphs"], 1):
        sents = []
        for si, s in enumerate(sentences(text), 1):
            if k == len(flat):
                break
            t, kept = times[k], old_sents.get(s, {})
            k += 1
            sents.append({"id": f"p{pi}s{si}", "en": s, "zh": kept.get("zh", ""), "phrases": kept.get("phrases", [])}
                         | ({"audio": {"start": t[0], "end": t[1]}} if t else {}))
        if not sents:
            break
        paragraphs.append({"id": f"p{pi}"} | ({"speaker": speaker} if speaker else {}) | {"sentences": sents})
    words = sum(len(s.split()) for s in flat)
    article_file.write_text(json.dumps({
        "id": lesson_id, "date": item["date"], "level": item.get("level", "B1"),
        "topic": item.get("topic", "VOA Learning English"), "category": item.get("category", "article"),
        "title": {"en": item["title"], "zh": old.get("title", {}).get("zh", "")},
        "summary_en": item["summary"], "word_count": words, "reading_minutes": max(1, round(words / 150)),
        "ai_generated": False, "audio": {"file": "audio.mp3", "duration": audio_duration(audio), "accent": "US"},
        "paragraphs": paragraphs, "vocabulary": old.get("vocabulary", []), "quiz": [],
        "sources": [{"title": "VOA Learning English", "url": item["url"]}], "episode": item.get("episode"),
        "alignment": round(ratio, 3),
    }, ensure_ascii=False, indent=1))
    log(f"  完成：{audio_duration(audio):.0f} 秒，词匹配率 {ratio:.0%}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("urls", nargs="*")
    ap.add_argument("--zone", help="栏目编号，如 1579（Science & Technology）")
    ap.add_argument("--count", type=int, default=3)
    ap.add_argument("--course", type=int, choices=COURSES, help="Let's Learn English：1 入门，2 初级")
    ap.add_argument("--lessons", nargs="+", default=["1-5"], help="课号，如 1-5 8，或 all")
    ap.add_argument("--library", type=Path, default=LIBRARY)
    ap.add_argument("--model", default="small.en")
    args = ap.parse_args()
    urls = args.urls + (zone_articles(args.zone, args.count) if args.zone else [])
    jobs = [(url, lambda url=url: parse(url)) for url in urls]
    if args.course:
        links = course_lessons(args.course)
        jobs += [(links[n], lambda n=n: parse_course(links[n], args.course, n))
                 for n in parse_numbers(args.lessons, sorted(links))]
    if not jobs:
        ap.error("给文章链接，或用 --zone 指定栏目、--course 指定对话课")
    for url, load in jobs:
        try:
            build(load(), args.library, args.model)
            update_index(args.library)
        except Exception as e:  # 一篇失败不影响其它
            log(f"  失败：{url}：{e}")


if __name__ == "__main__":
    main()
