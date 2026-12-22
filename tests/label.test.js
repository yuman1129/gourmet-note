import { describe, expect, it } from 'vitest';
import { normalizeLabelText, parseNutritionLabel } from '../js/domain/label.js';

describe('normalizeLabelText', () => {
  it('全角と、数字の間の空白・読み間違いをそろえる', () => {
    expect(normalizeLabelText('エネルギー　５ ２０ kca1')).toBe('エネルギー 520kcal');
    expect(normalizeLabelText('脂質 1O.5g')).toBe('脂質 10.5g');
    expect(normalizeLabelText('たんぱく質 15,2g')).toBe('たんぱく質 15.2g');
  });
});

describe('parseNutritionLabel', () => {
  it('コンビニ弁当の一般的な表示を読み取る', () => {
    const text = `栄養成分表示（1食当たり）
熱量 698kcal
たんぱく質 22.3g
脂質 25.1g
炭水化物 95.4g
食塩相当量 3.2g`;
    const r = parseNutritionLabel(text);
    expect(r.values).toMatchObject({ energy: 698, protein: 22.3, fat: 25.1, carbs: 95.4, salt: 3.2 });
    expect(r.found).toEqual(['energy', 'protein', 'fat', 'carbs', 'salt']);
    expect(r.per).toContain('1食');
    expect(r.notes).toEqual([]);
  });

  it('カップ麺の内訳つき表示では、合計（最初の数値）を使う', () => {
    const text = '栄養成分表示 1食(78g)当たり エネルギー 351kcal たんぱく質 10.5g 脂質 14.6g 炭水化物 44.5g 食塩相当量 4.9g (めん・かやく 2.0g スープ 2.9g)';
    const r = parseNutritionLabel(text);
    expect(r.values).toMatchObject({ energy: 351, protein: 10.5, fat: 14.6, carbs: 44.5, salt: 4.9 });
    expect(r.per).toBe('1食(78g)当たり');
  });

  it('糖質＋食物繊維の表示から炭水化物を計算し、ナトリウムから食塩相当量を換算する', () => {
    const text = 'エネルギー 200kcal\nたんぱく質 5.0g\n脂質 8.0g\n糖質 25.0g\n食物繊維 3.0g\nナトリウム 400mg';
    const r = parseNutritionLabel(text);
    expect(r.values.carbs).toBe(28);
    expect(r.values.salt).toBe(1);
    expect(r.notes).toHaveLength(2);
  });

  it('OCR の崩れ（空白・全角・1文字欠け）があっても読み取る', () => {
    const text = 'ネルギー：４ ８ ２ kca1\nタンパク質 １２．１ ｇ\n脂 質\n脂質 1 8 . 3g\n水化物 6 5,4g\n食塩相当 2.1g';
    const r = parseNutritionLabel(text);
    expect(r.values).toMatchObject({ energy: 482, protein: 12.1, fat: 18.3, carbs: 65.4, salt: 2.1 });
  });

  it('文字の間の空白と、似た漢字への読み間違い（炭→退）があっても読み取る', () => {
    const text = 'エネ ルギー 436kcal\nた ん ぱく 質 9.8g\n脂質 19.9g\n退 水 化物 54.6g\n食塩 相当 量 5.2g\n';
    expect(parseNutritionLabel(text).values).toMatchObject({ energy: 436, protein: 9.8, fat: 19.9, carbs: 54.6, salt: 5.2 });
  });

  it('100g当たりの表示なら、量を直すよう案内する', () => {
    const r = parseNutritionLabel('100g当たり エネルギー 450kcal 脂質 20g');
    expect(r.per).toBe('100g当たり');
    expect(r.notes.join()).toContain('100g当たり');
  });

  it('ありえない値と、見つからない項目は入れない', () => {
    const r = parseNutritionLabel('エネルギー 69800kcal たんぱく質 12g');
    expect(r.values.energy).toBeUndefined();
    expect(r.found).toEqual(['protein']);
    expect(parseNutritionLabel('').found).toEqual([]);
  });
});

describe('小数点の読み落とし', () => {
  it('エネルギーに合わない値は10で割って直す', () => {
    const r = parseNutritionLabel('エネルギー 45kcal\nたんぱく質 0g\n脂質 0g\n炭水化物 113g\n食塩相当量 0.04g');
    expect(r.values.carbs).toBe(11.3);
    expect(r.notes.join()).toContain('小数点');
  });
  it('正しい値はそのまま', () => {
    const r = parseNutritionLabel('エネルギー 600kcal\nたんぱく質 20g\n脂質 25g\n炭水化物 75g\n食塩相当量 3g');
    expect(r.values).toMatchObject({ protein: 20, fat: 25, carbs: 75 });
  });
});

describe('0 が英字の O に読まれたとき', () => {
  it('「脂質 Og」を 0g として読む', () => {
    const r = parseNutritionLabel('エネルギー46kcal、たんぱく質0g、脂質 Og、炭水化物 10.7g、食塩相当量0.20g');
    expect(r.values.fat).toBe(0);
    expect(r.values.protein).toBe(0);
    expect(r.values.carbs).toBe(10.7);
  });
});

describe('行の終わりで切れた栄養素名', () => {
  it('「食塩相」と「当量0.20g」が別の行でも読む', () => {
    const r = parseNutritionLabel('炭水化物 10.7g、食塩相\n当量0.20g、ナイアシン3mg');
    expect(r.values.salt).toBe(0.2);
  });
});
