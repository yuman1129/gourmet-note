import { describe, expect, it } from 'vitest';
import { buildIndex, displayName, normalize, search } from '../js/domain/search.js';

describe('normalize', () => {
  it('カタカナをひらがなに、全角を半角にし、記号を除く', () => {
    expect(normalize('トマト（生）')).toBe('とまと生');
    expect(normalize('ＡＢＣ　１')).toBe('abc1');
  });
});

describe('search', () => {
  const foods = [
    { id: '06182', n: '（トマト類） 赤色トマト 果実 生' },
    { id: '12004', n: '鶏卵 全卵 生' },
    { id: '06183', n: '（トマト類） 赤色ミニトマト 果実 生' },
  ];
  const common = [{ id: '12004', name: '卵', aliases: ['たまご', '玉子'] }];
  const index = buildIndex(foods, common);

  it('別名でも、よく食べる食品が見つかる', () => {
    expect(search(index, 'タマゴ')[0]).toMatchObject({ type: 'common', item: { id: '12004' } });
  });
  it('ひらがなで成分表の食品も見つかる', () => {
    const ids = search(index, 'とまと').map((r) => r.item.id);
    expect(ids).toEqual(['06182', '06183']);
  });
  it('スペース区切りはAND検索', () => {
    expect(search(index, 'トマト ミニ').map((r) => r.item.id)).toEqual(['06183']);
  });
  it('空の検索語は何も返さない', () => {
    expect(search(index, '  ')).toEqual([]);
  });
});

describe('displayName', () => {
  it('成分表の分類表示を外して読みやすくする', () => {
    expect(displayName('＜畜肉類＞ ぶた [大型種肉] ロース 脂身つき 生')).toBe('ぶた 大型種肉 ロース 脂身つき 生');
    expect(displayName('（トマト類） 赤色トマト 果実 生')).toBe('赤色トマト 果実 生');
  });
});

describe('search（料理）', () => {
  const index = buildIndex([{ id: '01048', n: 'こむぎ [中華めん類] 中華めん ゆで' }], [], [{ id: 'menu:ramen', name: 'ラーメン（外食）', aliases: ['らーめん', 'マック'] }]);
  it('外食メニューやマイ料理が別名で見つかり、成分表より先に出る', () => {
    expect(search(index, 'ラーメン')[0]).toMatchObject({ type: 'dish', item: { id: 'menu:ramen' } });
  });
});
