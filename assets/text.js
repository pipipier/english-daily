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
