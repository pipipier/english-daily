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

// 课程编号 = content/ 下的文件名：日期，同一天多课时加后缀，如 2026-12-16-b1
export const isValidId = (id) => typeof id === 'string' && /^\d{4}-\d{2}-\d{2}(-[A-Za-z0-9_-]+)?$/.test(id) && !id.endsWith('-');
export const loadIndex = () => fetchJSON('output/index.json');
export const loadLesson = (id) => fetchJSON(`output/${id}/article.json`);
export const audioUrl = (id, file) => `output/${id}/${file}`;
export const lessonUrl = (id) => `lesson.html?id=${encodeURIComponent(id)}`;

// 分类：news = 每日新闻（首页默认），article = 其它文章；没写 category 的算其它文章
export const CATEGORIES = { news: '每日新闻', article: '其它文章' };
export const categoryOf = (l) => (l?.category in CATEGORIES ? l.category : 'article');
export const inCategory = (lessons, cat) => lessons.filter((l) => categoryOf(l) === cat);
// 列表里紧挨着的上一篇、下一篇；到头了或不在列表里就是 null
export function neighborsOf(lessons, id) {
  const i = lessons.findIndex((l) => l.id === id);
  return { prev: lessons[i - 1] ?? null, next: i < 0 ? null : lessons[i + 1] ?? null };
}
export const homeUrl = (cat) => (cat === 'article' ? './#article' : './');
