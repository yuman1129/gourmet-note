import { describe, expect, it } from 'vitest';
import {
  achievement, addDays, dailyTotals, dishPerServing, entryVector, pfcRatio, scale, toDateKey,
} from '../js/domain/calc.js';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';

// テスト用の小さな食品データ（値は13項目、100gあたり）
const vec = (o) => NUTRIENT_KEYS.map((k) => o[k] ?? 0);
const rice = { id: 'R', v: vec({ energy: 156, protein: 2, carbs: 35 }) };
const soy = { id: 'S', v: vec({ energy: 76, protein: 6, salt: 14.5 }) };
const unknown = { id: 'U', v: NUTRIENT_KEYS.map(() => null) };
const foodsById = new Map([rice, soy, unknown].map((f) => [f.id, f]));

describe('scale', () => {
  it('100gあたりの値をグラム数で換算し、null は 0 にする', () => {
    expect(scale([100, null], 150)).toEqual([150, 0]);
  });
});

describe('dishPerServing', () => {
  it('材料と調味料を合計して人数で割る', () => {
    const dish = { servings: 2, ingredients: [{ foodId: 'R', grams: 200 }], seasonings: [{ foodId: 'S', grams: 20 }] };
    const v = dishPerServing(dish, foodsById);
    expect(v[0]).toBeCloseTo((312 + 15.2) / 2);
    expect(v[NUTRIENT_KEYS.indexOf('salt')]).toBeCloseTo(1.45);
  });
  it('栄養成分表示から登録した料理は表示の値を使う', () => {
    const v = dishPerServing({ name: '弁当', nutrition: { energy: 650, protein: 20, salt: 2.8 } }, foodsById);
    expect(v[0]).toBe(650);
    expect(v[NUTRIENT_KEYS.indexOf('salt')]).toBe(2.8);
    expect(v[NUTRIENT_KEYS.indexOf('iron')]).toBe(0);
  });
  it('存在しない食品番号はエラーにする', () => {
    expect(() => dishPerServing({ servings: 1, ingredients: [{ foodId: 'X', grams: 1 }] }, foodsById)).toThrow();
  });
});

describe('entryVector / dailyTotals', () => {
  const dishesById = new Map([['D', { servings: 1, ingredients: [{ foodId: 'R', grams: 100 }] }]]);
  it('食品はグラム、料理は人前で計算する', () => {
    expect(entryVector({ ref: { type: 'food', id: 'R' }, grams: 150 }, foodsById, dishesById)[0]).toBe(234);
    expect(entryVector({ ref: { type: 'dish', id: 'D' }, servings: 2 }, foodsById, dishesById)[0]).toBe(312);
  });
  it('見つからない食品・料理は 0 として扱う', () => {
    expect(entryVector({ ref: { type: 'food', id: 'X' }, grams: 100 }, foodsById, dishesById)[0]).toBe(0);
  });
  it('1日の合計を栄養素名つきで返す', () => {
    const totals = dailyTotals(
      [
        { ref: { type: 'food', id: 'R' }, grams: 150 },
        { ref: { type: 'food', id: 'S' }, grams: 10 },
      ],
      foodsById,
      dishesById,
    );
    expect(totals.energy).toBeCloseTo(241.6);
    expect(totals.salt).toBeCloseTo(1.45);
  });
});

describe('achievement / pfcRatio', () => {
  it('目標に対する%を返す', () => {
    expect(achievement({ energy: 1000 }, { energy: 2000 }).energy).toBe(50);
  });
  it('PFC比率の合計は100%、何も食べていなければ0', () => {
    const r = pfcRatio({ protein: 25, fat: 0, carbs: 75 });
    expect(r.protein + r.fat + r.carbs).toBeCloseTo(100);
    expect(pfcRatio({ protein: 0, fat: 0, carbs: 0 })).toEqual({ protein: 0, fat: 0, carbs: 0 });
  });
});

describe('日付', () => {
  it('ローカル日付を YYYY-MM-DD にし、月またぎも計算できる', () => {
    expect(toDateKey(new Date(2027, 0, 5))).toBe('2027-01-05');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('fluidIntake', () => {
  it('水の記録と飲み物の量を合計し、食べ物は数えない', async () => {
    const { fluidIntake } = await import('../js/domain/calc.js');
    const entries = [
      { ref: { type: 'water' }, ml: 200 },
      { ref: { type: 'food', id: '16037' }, grams: 500 },
      { ref: { type: 'food', id: '01088' }, grams: 150 },
      { ref: { type: 'dish', id: 'x' }, servings: 1 },
    ];
    expect(fluidIntake(entries, (id) => id.startsWith('16'))).toBe(700);
  });
});

describe('自分で追加した材料', () => {
  it('材料に100gあたりの値があれば、成分表になくても計算できる', async () => {
    const { dishPerServing, per100FromBasic } = await import('../js/domain/calc.js');
    const per100 = per100FromBasic({ energy: 200, protein: 10, fat: 5, carbs: 30, salt: 1 });
    expect(per100.length).toBe(13);
    const v = dishPerServing({ servings: 2, ingredients: [{ foodId: 'my:x', grams: 300, per100 }] }, new Map());
    expect(v[0]).toBe(300);
    expect(v[1]).toBe(15);
  });
});
