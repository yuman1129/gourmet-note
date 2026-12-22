import { describe, expect, it } from 'vitest';
import { cookableDishes, foodKey, ingredientLabel, pantryKeys, shoppingList } from '../js/domain/recipes.js';

const foods = new Map(
  [
    ['11220', 11, '＜鳥肉類＞ にわとり [若どり・主品目] むね 皮なし 生'],
    ['11221', 11, '＜鳥肉類＞ にわとり [若どり・主品目] もも 皮つき 生'],
    ['06061', 6, '（キャベツ類） キャベツ 結球葉 生'],
    ['12004', 12, '鶏卵 全卵 生'],
    ['12005', 12, '鶏卵 全卵 ゆで'],
    ['01083', 1, 'こめ [水稲穀粒] 精白米 うるち米'],
    ['01088', 1, 'こめ [水稲めし] 精白米 うるち米'],
    ['17012', 17, '＜調味料類＞ （食塩類） 食塩'],
    ['10164', 10, '＜魚類＞ （さば類） 缶詰 水煮'],
  ].map(([id, g, n]) => [id, { id, g, n }]),
);

describe('食材の鍵', () => {
  it('生・ゆで・皮なしなどの違いは同じ食材とみなす', () => {
    expect(foodKey(foods.get('12004').n)).toBe(foodKey(foods.get('12005').n));
    expect(foodKey(foods.get('11220').n)).not.toBe(foodKey(foods.get('11221').n));
  });
  it('表示名', () => {
    expect(ingredientLabel(foods.get('11220'))).toBe('鶏むね肉');
    expect(ingredientLabel(foods.get('10164'))).toBe('さば缶');
    expect(ingredientLabel(foods.get('12004'), [{ id: '12004', name: '卵' }])).toBe('卵');
  });
});

describe('買った食材で作れる料理', () => {
  const pantry = pantryKeys([{ foodId: '11220' }, { foodId: '06061' }, { foodId: '01083' }], foods);
  it('お米を買えば、ごはんも家にあるとみなす', () => {
    expect(pantry.has(foodKey(foods.get('01088').n))).toBe(true);
  });
  it('材料を多く使える料理から並べ、材料1つの料理は出さない', () => {
    const dishes = [
      { id: 'a', name: '鶏キャベツ炒め', ingredients: [{ foodId: '11220', grams: 100 }, { foodId: '06061', grams: 100 }, { foodId: '17012', grams: 1 }] },
      { id: 'b', name: '鶏とゆで卵', ingredients: [{ foodId: '11220', grams: 100 }, { foodId: '12005', grams: 50 }] },
      { id: 'c', name: 'ごはん', ingredients: [{ foodId: '01088', grams: 150 }] },
      { id: 'd', name: '卵だけ', ingredients: [{ foodId: '12004', grams: 50 }, { foodId: '12005', grams: 50 }] },
    ];
    const r = cookableDishes(dishes, pantry, foods);
    expect(r.map((x) => x.dish.id)).toEqual(['a', 'b']);
    expect(r[0].coverage).toBe(1); // 食塩は家にあるもの
    expect(r[1].missing.map((i) => i.foodId)).toEqual(['12005']);
  });
});

describe('献立の買い物リスト', () => {
  it('同じ食材は合計し、ごはんはお米の量にして、調味料は分ける', () => {
    const items = [
      { name: '親子丼', servings: 1, ingredients: [{ foodId: '01088', grams: 210 }, { foodId: '11221', grams: 80 }, { foodId: '12004', grams: 50 }], seasonings: [{ foodId: '17012', grams: 1 }] },
      { name: 'ゆで卵', servings: 1, ingredients: [{ foodId: '12005', grams: 50 }] },
    ];
    const pantry = pantryKeys([{ foodId: '01083' }], foods);
    const r = shoppingList(items, foods, pantry, 2);
    expect(r.buy.map((x) => [x.foodId, x.grams])).toEqual([['11221', 160], ['12004', 200]]);
    expect(r.have.map((x) => [x.foodId, x.grams])).toEqual([['01083', 200]]);
    expect(r.seasonings).toHaveLength(1);
  });
});

describe('部位の違いをまとめる鍵', () => {
  it('豚こま（ロース）を買えば、豚バラを使う料理も作れることにする。ハムやひき肉は別', async () => {
    const { looseKey } = await import('../js/domain/recipes.js');
    expect(looseKey('＜畜肉類＞ ぶた [大型種肉] ロース 脂身つき 生')).toBe('豚肉');
    expect(looseKey('＜畜肉類＞ ぶた [大型種肉] ばら 脂身つき 生')).toBe('豚肉');
    expect(looseKey('＜畜肉類＞ ぶた [ハム類] ロースハム ロースハム')).toBeNull();
    expect(looseKey('＜畜肉類＞ ぶた [ひき肉] 生')).toBeNull();
    expect(looseKey('（もやし類） りょくとうもやし 生')).toBe('もやし');
    expect(looseKey('（ねぎ類） 根深ねぎ 葉 軟白 生')).toBe('ねぎ');
    expect(looseKey('（たまねぎ類） たまねぎ りん茎 生')).toBeNull();
  });
});
