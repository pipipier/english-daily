// 复习间隔与连续学习天数（纯函数，日期都是本地 YYYY-MM-DD）

// 第 n 格答对后，隔多少天再复习
export const INTERVALS = [0, 1, 2, 4, 7, 15, 30];

export const localDate = (d = new Date()) => new Date(d).toLocaleDateString('sv-SE');

export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function nextReview(word, known, today) {
  if (!known) return { box: 0, due: addDays(today, 1) };
  const box = Math.min((word.box ?? 0) + 1, INTERVALS.length - 1);
  return { box, due: addDays(today, INTERVALS[box]) };
}

export const isDue = (word, today) => (word.due ?? today) <= today;

export function streak(days, today) {
  const set = new Set(days);
  let day = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(day)) {
    n += 1;
    day = addDays(day, -1);
  }
  return n;
}
