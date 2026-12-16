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
