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
