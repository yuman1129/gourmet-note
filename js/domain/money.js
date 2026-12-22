// 食費の集計（日・月・年）
import { toDateKey } from './calc.js';

/** 記録から、日ごとの食費（円）を集計する。値段のない記録は数えない */
export function spendByDate(logs) {
  const map = new Map();
  for (const l of logs) {
    if (l.price == null) continue;
    map.set(l.date, (map.get(l.date) ?? 0) + l.price);
  }
  return map;
}

/** 月ごと（1〜12月）の食費 */
export function spendByMonth(logs, year) {
  const months = Array(12).fill(0);
  for (const l of logs) {
    if (l.price == null || !l.date.startsWith(`${year}-`)) continue;
    months[Number(l.date.slice(5, 7)) - 1] += l.price;
  }
  return months;
}

/**
 * カレンダーの表（日曜はじまり）。前後の月の日は null
 * @returns {(string|null)[][]} 週ごとの日付キー
 */
export function monthGrid(year, month) {
  const first = new Date(year, month - 1, 1);
  const days = new Date(year, month, 0).getDate();
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => toDateKey(new Date(year, month - 1, i + 1)))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** 期間の合計・記録した日の平均 */
export function summarizeSpend(byDate, keys) {
  const values = keys.map((k) => byDate.get(k)).filter((v) => v != null);
  const total = values.reduce((s, v) => s + v, 0);
  return { total, days: values.length, perDay: values.length ? Math.round(total / values.length) : 0 };
}

/** 外食と自炊に分けた食費（place のない記録は「その他」） */
export function spendByPlace(logs) {
  const r = { out: 0, home: 0, other: 0 };
  for (const l of logs) {
    if (l.price == null) continue;
    r[l.place === 'out' ? 'out' : l.place === 'home' ? 'home' : 'other'] += l.price;
  }
  return r;
}
