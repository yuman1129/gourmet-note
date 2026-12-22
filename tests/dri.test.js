import { describe, expect, it } from 'vitest';
import { ageGroupIndex, computeTargets } from '../js/domain/dri.js';

describe('ageGroupIndex', () => {
  it('年齢区分の境界を正しく判定する', () => {
    expect(ageGroupIndex(18)).toBe(0);
    expect(ageGroupIndex(29)).toBe(0);
    expect(ageGroupIndex(30)).toBe(1);
    expect(ageGroupIndex(64)).toBe(2);
    expect(ageGroupIndex(75)).toBe(4);
    expect(ageGroupIndex(99)).toBe(4);
  });
  it('18歳未満はエラー', () => {
    expect(() => ageGroupIndex(17)).toThrow(RangeError);
  });
});

describe('computeTargets', () => {
  it('22歳男性・63kg・ふつう の推定エネルギー必要量は 23.7×63×1.75 ≒ 2610kcal', () => {
    const { targets, meta } = computeTargets({ age: 22, sex: 'male', weightKg: 63, activity: 1 });
    expect(targets.energy).toBe(2610);
    expect(meta.ageGroup).toBe('18〜29歳');
    expect(targets.protein).toBe(65);
    expect(targets.salt).toBe(7.5);
    expect(targets.vitB1).toBe(1.1);
  });

  it('女性で月経ありなら鉄の推奨量が高くなる', () => {
    const base = { age: 25, sex: 'female', weightKg: 51, activity: 1 };
    expect(computeTargets(base).targets.iron).toBe(6.0);
    expect(computeTargets({ ...base, menstruating: true }).targets.iron).toBe(10.0);
  });

  it('65歳以上の女性は月経ありでも月経なしの値を使う', () => {
    const t = computeTargets({ age: 70, sex: 'female', weightKg: 50, activity: 1, menstruating: true });
    expect(t.targets.iron).toBe(6.0);
  });

  it('75歳以上で活動量「高い」は「ふつう」の値で計算する', () => {
    const high = computeTargets({ age: 80, sex: 'male', weightKg: 60, activity: 2 });
    const normal = computeTargets({ age: 80, sex: 'male', weightKg: 60, activity: 1 });
    expect(high.targets.energy).toBe(normal.targets.energy);
  });

  it('脂質と炭水化物はエネルギー比の範囲から計算する', () => {
    const { ranges, kind } = computeTargets({ age: 22, sex: 'male', weightKg: 63, activity: 1 });
    // 2610kcal × 20〜30% ÷ 9
    expect(ranges.fat).toEqual([58, 87]);
    expect(kind.salt).toBe('max');
    expect(kind.vitC).toBe('min');
  });

  it('不正な入力はエラー', () => {
    expect(() => computeTargets({ age: 22, sex: 'x', weightKg: 60 })).toThrow(TypeError);
    expect(() => computeTargets({ age: 22, sex: 'male', weightKg: 0 })).toThrow(RangeError);
  });
});

describe('computeTargets（未設定・体重なし）', () => {
  it('体重が未入力なら参照体重（18〜29歳男性 63.0kg）で計算する', () => {
    const t = computeTargets({ age: 22, sex: 'male', weightKg: null, activity: 1 });
    expect(t.targets.energy).toBe(2610);
    expect(t.meta.estimated).toBe(true);
  });
  it('性別が未設定なら男女の平均を使う', () => {
    const t = computeTargets({ age: 25, sex: 'unspecified', weightKg: null, activity: 1 });
    // 男性 2610 と 女性 22.1×51.0×1.75≒1970 の平均
    expect(t.targets.energy).toBe(2290);
    expect(t.targets.protein).toBe(57.5);
    expect(t.targets.salt).toBe(7);
  });
});

describe('年代ごとの目標', () => {
  it('5つの年代を返し、自分の年代に印をつける。高齢になるほどエネルギーは減る', async () => {
    const { targetsByAgeGroup } = await import('../js/domain/dri.js');
    const rows = targetsByAgeGroup({ age: 55, sex: 'female', weightKg: 55, activity: 1 });
    expect(rows.map((r) => r.label)).toEqual(['18〜29歳', '30〜49歳', '50〜64歳', '65〜74歳', '75歳以上']);
    expect(rows.filter((r) => r.current).map((r) => r.label)).toEqual(['50〜64歳']);
    expect(rows[4].targets.energy).toBeLessThan(rows[1].targets.energy);
  });
});
