import { describe, expect, it } from 'vitest';
import { explainError, parseJsonText } from '../js/ai/gemini.js';
import { fitToTotal, productToDish, toPackage } from '../js/ai/features.js';

describe('Gemini の答えの読み取り', () => {
  it('```json で囲まれていても JSON を取り出す', () => {
    expect(parseJsonText('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonText('はい\n```json\n{"a":2}\n```')).toEqual({ a: 2 });
  });
  it('エラーをわかりやすくする', () => {
    expect(explainError(400, { error: { message: 'API key not valid' } }).message).toContain('APIキーが正しくありません');
    expect(explainError(429).retryNext).toBe(true);
    expect(explainError(404).retryNext).toBe(true);
    expect(explainError(403).retryNext).toBe(false);
  });
});

describe('栄養成分表示', () => {
  it('100mLあたりの値を、500mLの1本分に直す', () => {
    const r = toPackage({ per_text: '100ml当たり', per_amount: 100, package_amount: 500, energy: 45, protein: 0, fat: 0, carbs: 11.3, salt: 0.04 });
    expect(r.factor).toBe(5);
    expect(r.values).toEqual({ energy: 225, protein: 0, fat: 0, carbs: 56.5, salt: 0.2 });
  });
  it('1本あたりの表示や内容量が不明のときはそのまま', () => {
    expect(toPackage({ per_amount: 0, package_amount: 500, energy: 100 }).factor).toBe(1);
    expect(toPackage({ per_amount: 500, package_amount: 500, energy: 100 }).values.energy).toBe(100);
  });
});

describe('レシートの税の割り振り', () => {
  it('合計に合わせて比例配分し、端数は最後で合わせる', () => {
    const items = fitToTotal([{ price: 100 }, { price: 200 }, { price: 300 }], 648);
    expect(items.map((i) => i.price)).toEqual([108, 216, 324]);
    expect(items.reduce((s, i) => s + i.price, 0)).toBe(648);
  });
  it('合計が小さいか無いときは変えない', () => {
    expect(fitToTotal([{ price: 100 }], 0)[0].price).toBe(100);
    expect(fitToTotal([{ price: 100 }], 90)[0].price).toBe(100);
  });
});

describe('productToDish（AIで調べた商品をマイ料理に）', () => {
  it('飲み物は内容量・カフェイン・甘い飲み物の印を持ち、AIの目安として保存する', () => {
    const d = productToDish({ name: 'モンスターエナジー', maker: 'アサヒ飲料', size: '355ml缶', amount: 355, is_drink: true, energy: 177.5, protein: 0, fat: 0, carbs: 44.04, salt: 0.66, caffeine: 142, alcohol: 0, sweet: true, price: 230, confidence: 'high' }, 'x1');
    expect(d).toMatchObject({ id: 'x1', name: 'モンスターエナジー（355ml缶）', ai: true, role: 'drink', volumeMl: 355, extras: { caffeine: 142 }, sweet: true, price: 230 });
    expect(d.nutrition).toEqual({ energy: 178, protein: 0, fat: 0, carbs: 44, salt: 0.7 });
    expect(d.extras.alcohol).toBeUndefined();
  });
  it('食べ物は内容量を水分にせず、カフェインもなければ持たない', () => {
    const d = productToDish({ name: 'じゃがりこ サラダ', amount: 57, is_drink: false, energy: 285, protein: 4, fat: 14, carbs: 36, salt: 0.7, confidence: 'medium' }, 'x2');
    expect(d.volumeMl).toBeUndefined();
    expect(d.extras).toBeUndefined();
    expect(d.role).toBe('set');
    expect(d.name).toBe('じゃがりこ サラダ');
  });
});

describe('長いレシートを分ける', () => {
  it('ふつうの写真は分けない', async () => {
    const { tallSlices } = await import('../js/ai/gemini.js');
    expect(tallSlices(1000, 1500)).toEqual([{ top: 0, height: 1500 }]);
  });
  it('縦に長いレシートは少し重ねて上から順に分け、最大3枚まで', async () => {
    const { tallSlices } = await import('../js/ai/gemini.js');
    const s = tallSlices(600, 3000);
    expect(s.length).toBe(3);
    expect(s[0].top).toBe(0);
    expect(s.at(-1).top + s.at(-1).height).toBe(3000);
    for (let i = 1; i < s.length; i += 1) expect(s[i].top).toBeLessThan(s[i - 1].top + s[i - 1].height);
    expect(tallSlices(300, 9000).length).toBe(3);
  });
});
