import { describe, expect, it } from 'vitest';
import { ingredientPrice, priceFromPurchases, totalAmount, unitPrices } from '../js/domain/shopping.js';

const buy = (foodId, grams, count, price, date = '2026-12-01', createdAt = 0) => ({ foodId, grams, count, price, date, createdAt });

describe('買い物の単価', () => {
  it('量×個数で割る', () => {
    expect(totalAmount(buy('x', 200, 3, 600))).toBe(600);
    const p = unitPrices([buy('11220', 300, 2, 600)]);
    expect(p.get('11220')).toBeCloseTo(1); // 600円 / 600g
  });
  it('新しい3回分の平均。量や値段がないものは使わない', () => {
    const p = unitPrices([
      buy('a', 100, 1, 1000, '2026-01-01'), // 古いので使わない
      buy('a', 100, 1, 100, '2026-12-01'),
      buy('a', 100, 1, 200, '2026-12-02'),
      buy('a', 100, 1, 300, '2026-12-03'),
      buy('b', null, 1, 300),
      { name: '名前だけ', price: 500, date: '2026-12-01' },
    ]);
    expect(p.get('a')).toBeCloseTo(2); // 600円 / 300g
    expect(p.has('b')).toBe(false);
    expect(p.size).toBe(1);
  });
  it('お米を買って、ごはんで食べたときは炊いた重さで割る', () => {
    const p = unitPrices([buy('01083', 5000, 1, 2100)]); // 5kg 2100円 → 0.42円/g
    expect(ingredientPrice('01083', 100, p)).toBeCloseTo(42);
    expect(ingredientPrice('01088', 210, p)).toBeCloseTo(42); // ごはん210g = 米100g
    expect(ingredientPrice('99999', 100, p)).toBeNull();
  });
  it('マイ料理の一食分', () => {
    const p = unitPrices([buy('11220', 300, 1, 300), buy('01083', 5000, 1, 2100)]);
    const r = priceFromPurchases([{ foodId: '11220', grams: 200 }, { foodId: '01088', grams: 420 }, { foodId: '17007', grams: 10 }], p, 2);
    expect(r).toEqual({ yen: Math.round((200 + 84) / 2), known: 2, total: 3 });
  });
});
