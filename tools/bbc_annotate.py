#!/usr/bin/env python3
"""给本地课程库里的课程加中文翻译、重点短语和生词表。

分两步，中间的翻译由人或 AI 完成：
    tools/bbc_annotate.py export 3 > work/eaw03.in.json     # 导出待翻译的句子
    tools/bbc_annotate.py apply 3 work/eaw03.out.json       # 校验并写回课程

导出的格式：
    {"episode": 3, "title": "...", "sentences": [{"id": "p1s1", "speaker": "Anna", "en": "..."}]}
写回时要的格式：
    {"title_zh": "...",
     "sentences": [{"id": "p1s1", "zh": "...", "phrases": [{"text": "...", "pos": "phr.", "meaning": "...", "note": "..."}]}],
     "vocabulary": [{"word": "...", "ipa": "/.../", "pos": "n.", "meaning": "...", "collocation": "...", "example": "..."}]}
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bbc_eaw import LIBRARY, update_index  # noqa: E402


def article_path(key: str) -> Path:
    """key 是集数（English at Work）或课程 id 里的一段（如 voa7998765）。"""
    pattern = f"*-eaw{int(key):02d}" if key.isdigit() else f"*{key}*"
    found = sorted(LIBRARY.glob(f"{pattern}/article.json"))
    if len(found) != 1:
        raise SystemExit(f"课程库里找到 {len(found)} 个匹配 {key} 的课程")
    return found[0]


def export(episode: str) -> None:
    a = json.loads(article_path(episode).read_text())
    out = {"episode": episode, "title": a["title"]["en"], "sentences": [
        {"id": s["id"], "speaker": p.get("speaker", ""), "en": s["en"]}
        for p in a["paragraphs"] for s in p["sentences"]]}
    print(json.dumps(out, ensure_ascii=False, indent=1))


def has_chinese(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text or ""))


def apply(episode: str, source: Path) -> None:
    path = article_path(episode)
    a = json.loads(path.read_text())
    data = json.loads(source.read_text())
    by_id = {s["id"]: s for s in data.get("sentences", [])}
    sents = [s for p in a["paragraphs"] for s in p["sentences"]]

    problems = []
    # 只有人名或语气词的句子，译文可以没有汉字，但不能空着
    missing = [s["id"] for s in sents if not (by_id.get(s["id"], {}).get("zh") or "").strip()]
    if missing:
        problems.append(f"缺中文翻译的句子：{missing[:10]}{' …' if len(missing) > 10 else ''}")
    unknown = sorted(set(by_id) - {s["id"] for s in sents})
    if unknown:
        problems.append(f"课程里没有这些句子 id：{unknown[:10]}")
    if not has_chinese(data.get("title_zh", "")):
        problems.append("缺 title_zh")
    if problems:
        raise SystemExit(f"{episode} 没有写回：\n  " + "\n  ".join(problems))

    dropped = 0
    for s in sents:
        new = by_id[s["id"]]
        s["zh"] = new["zh"].strip()
        phrases = []
        for ph in new.get("phrases") or []:
            text = (ph.get("text") or "").strip()
            # 网页靠在句子里找到这段文字来画虚线：找不到的标注没有用，丢掉
            if not text or text.lower() not in s["en"].lower() or not has_chinese(ph.get("meaning", "")):
                dropped += 1
                continue
            item = {"text": text, "pos": (ph.get("pos") or "").strip(), "meaning": ph["meaning"].strip()}
            if (ph.get("note") or "").strip():
                item["note"] = ph["note"].strip()
            phrases.append(item)
        s["phrases"] = phrases
    a["title"]["zh"] = data["title_zh"].strip()
    a["vocabulary"] = [v for v in data.get("vocabulary") or [] if v.get("word") and has_chinese(v.get("meaning", ""))]
    path.write_text(json.dumps(a, ensure_ascii=False, indent=1))
    update_index(LIBRARY)
    marked = sum(len(s["phrases"]) for s in sents)
    print(f"{episode} 已写回：{len(sents)} 句，{marked} 个短语，{len(a['vocabulary'])} 个生词"
          + (f"；丢掉 {dropped} 个在句中找不到的短语" if dropped else ""))


def main() -> None:
    if len(sys.argv) >= 3 and sys.argv[1] == "export":
        export(sys.argv[2])
    elif len(sys.argv) == 4 and sys.argv[1] == "apply":
        apply(sys.argv[2], Path(sys.argv[3]))
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
