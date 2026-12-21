import { describe, expect, it } from 'vitest';
import { monthGrid, spendByDate, spendByMonth, summarizeSpend } from '../js/domain/money.js';

const logs = [
  { date: '2026-12-01', price: 500 },
  { date: '2026-12-01', price: 300 },
  { date: '2026-12-02', price: null },
  { date: '2026-12-03' },
  { date: '2026-11-15', price: 1000 },
  { date: '2025-12-01', price: 9999 },
];

describe('食費の集計', () => {
  it('日ごとに合計し、値段のない記録は数えない', () => {
    const m = spendByDate(logs);
    expect(m.get('2026-12-01')).toBe(800);
    expect(m.has('2026-12-02')).toBe(false);
    expect(m.has('2026-12-03')).toBe(false);
  });
  it('月ごとはその年だけ', () => {
    const months = spendByMonth(logs, 2026);
    expect(months[11]).toBe(800);
    expect(months[10]).toBe(1000);
    expect(months.reduce((a, b) => a + b)).toBe(1800);
  });
  it('平均は記録した日だけで割る', () => {
    const m = spendByDate(logs);
    expect(summarizeSpend(m, ['2026-12-01', '2026-12-02', '2026-11-15'])).toEqual({ total: 1800, days: 2, perDay: 900 });
    expect(summarizeSpend(m, ['2026-01-01'])).toEqual({ total: 0, days: 0, perDay: 0 });
  });
});

describe('カレンダー', () => {
  it('2026年12月は火曜はじまりで31日', () => {
    const weeks = monthGrid(2026, 12);
    expect(weeks[0].slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
  it('うるう年の2月', () => {
    expect(monthGrid(2028, 2).flat().filter(Boolean).at(-1)).toBe('2028-02-29');
  });
});
