import { describe, expect, it } from 'vitest';
import { spendByPlace } from '../js/domain/money.js';
import { chainToDish } from '../js/ai/features.js';
import { isEatOutDish } from '../js/ui/ai-chain.js';

describe('外食と自炊', () => {
  it('食費を外食・自炊・その他に分ける', () => {
    const logs = [
      { price: 900, place: 'out' },
      { price: 300, place: 'home' },
      { price: 200 },
      { place: 'out' },
    ];
    expect(spendByPlace(logs)).toEqual({ out: 900, home: 300, other: 200 });
  });
  it('チェーン店のメニューを外食のマイ料理にする（AIの目安）', () => {
    const d = chainToDish('すき家', { name: '牛丼 並盛', energy: 733.4, protein: 22.94, fat: 25, carbs: 104, salt: 2.66, price: 450 }, 'x');
    expect(d).toMatchObject({ id: 'x', name: '牛丼 並盛', shop: 'すき家', eatOut: true, ai: true, price: 450, servings: 1 });
    expect(d.nutrition).toEqual({ energy: 733, protein: 22.9, fat: 25, carbs: 104, salt: 2.7 });
    expect(isEatOutDish(d)).toBe(true);
    expect(chainToDish('すき家', { name: 'a', energy: 1, price: 0 }, 'y').price).toBeUndefined();
  });
  it('お店のメニュー区分でも外食とみなす', () => {
    expect(isEatOutDish({ category: 'ファストフード' })).toBe(true);
    expect(isEatOutDish({ name: '母のカレー' })).toBe(false);
  });
});
