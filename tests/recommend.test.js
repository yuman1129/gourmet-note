import { describe, expect, it } from 'vitest';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';
import { findShortfalls, nextMealLabel, recommend } from '../js/domain/recommend.js';

const vec = (o) => NUTRIENT_KEYS.map((k) => o[k] ?? 0);
const targets = { energy: 2000, protein: 60, fiber: 20, salt: 7.5, calcium: 700, iron: 7, vitA: 800, vitD: 9, vitB1: 1.1, vitB2: 1.6, vitC: 100 };
const full = { ...targets, salt: 3 }; // 全部足りている状態

describe('findShortfalls', () => {
  it('20%以上足りない栄養素を不足率の大きい順に返す', () => {
    const totals = { ...full, iron: 1.4, vitC: 70, calcium: 600 };
    const s = findShortfalls(totals, targets);
    expect(s.map((x) => x.key)).toEqual(['iron', 'vitC']);
    expect(s[0].ratio).toBeCloseTo(0.8);
  });
});

describe('recommend', () => {
  const candidates = [
    { id: 'spinach', name: 'ほうれん草', group: 'veg', portion: '小鉢', vector: vec({ energy: 16, iron: 0.6, vitC: 13 }) },
    { id: 'liver', name: 'レバー', group: 'meat', portion: '50g', vector: vec({ energy: 50, iron: 4.5, vitA: 7000 }) },
    { id: 'kiwi', name: 'キウイ', group: 'fruit', portion: '1個', vector: vec({ energy: 43, vitC: 60 }) },
    { id: 'pickles', name: '漬物', group: 'veg2', portion: '1皿', vector: vec({ energy: 20, iron: 1, salt: 6 }) },
    { id: 'cake', name: 'ケーキ', group: 'sweets', portion: '1個', vector: vec({ energy: 2500, iron: 3 }) },
  ];

  it('不足がなければ何も提案しない', () => {
    expect(recommend(full, targets, candidates).items).toEqual([]);
  });

  it('鉄が不足していれば、鉄を多く含む食品を最初に出す', () => {
    const totals = { ...full, iron: 1 };
    const { focus, items } = recommend(totals, targets, candidates);
    expect(focus[0].key).toBe('iron');
    expect(items[0].id).toBe('liver');
    expect(items[0].reason.key).toBe('iron');
    expect(items[0].reason.coverage).toBeCloseTo(0.75);
  });

  it('食塩やエネルギーの枠を大きく超えるものは出さない', () => {
    const totals = { ...full, iron: 1, salt: 7, energy: 1900 };
    const ids = recommend(totals, targets, candidates).items.map((i) => i.id);
    expect(ids).not.toContain('pickles');
    expect(ids).not.toContain('cake');
  });

  it('同じ食品群からは1つまでにする', () => {
    const totals = { ...full, vitC: 0 };
    const dup = [...candidates, { id: 'kiwi2', name: 'キウイ2', group: 'fruit', portion: '1個', vector: vec({ vitC: 59 }) }];
    const groups = recommend(totals, targets, dup).items.map((i) => i.id);
    expect(groups.filter((id) => id.startsWith('kiwi'))).toHaveLength(1);
  });
});

describe('recommend（複数の不足）', () => {
  it('不足している栄養素がそれぞれ補えるように選ぶ', () => {
    const totals = { ...full, vitB1: 0.1, calcium: 50 };
    const cands = [
      { id: 'pork', name: '豚肉', group: 'meat', portion: '100g', vector: vec({ energy: 250, vitB1: 0.7 }) },
      { id: 'ham', name: 'ハム', group: 'meat2', portion: '100g', vector: vec({ energy: 200, vitB1: 0.6 }) },
      { id: 'milk', name: '牛乳', group: 'milk', portion: '200g', vector: vec({ energy: 120, calcium: 220 }) },
    ];
    const items = recommend(totals, targets, cands, { count: 2 }).items;
    expect(items.map((i) => i.reason.key).sort()).toEqual(['calcium', 'vitB1']);
  });
});

describe('nextMealLabel', () => {
  it('時刻に応じて次の食事を返す', () => {
    expect(nextMealLabel(7)).toBe('朝食');
    expect(nextMealLabel(12)).toBe('昼食');
    expect(nextMealLabel(18)).toBe('夕食');
    expect(nextMealLabel(22)).toBe('明日の朝食');
  });
});
