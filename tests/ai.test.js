import { describe, expect, it } from 'vitest';
import { explainError, parseJsonText } from '../js/ai/gemini.js';
import { fitToTotal, toPackage } from '../js/ai/features.js';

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
