// 本地课程用的 data.js：读数据照旧用线上那份，只把分类换成按课程类型分
export * from '../../assets/data.js';

export const CATEGORIES = { starter: '入门对话', elementary: '初级对话', work: '职场对话', article: '科普短文' };
export const categoryOf = (l) => (l?.category in CATEGORIES ? l.category : 'article');
export const inCategory = (lessons, cat) => lessons.filter((l) => categoryOf(l) === cat);
export const homeUrl = (cat) => `./#${cat}`;
