import { describe, expect, it } from 'vitest';
import { HOME_TIPS, PAGE_HINTS, TOUR, homeLines } from '../js/domain/guide.js';
import { MOODS } from '../js/ui/mascot.js';

const targets = { energy: 2000, protein: 65, salt: 7.5, vitC: 100 };
const totals = { energy: 1200, protein: 40, salt: 4, vitC: 20 };
const base = { isToday: true, hour: 12, count: 2, totals, targets };

describe('homeLines', () => {
  it('記録がないときは、時間に合ったあいさつをする', () => {
    expect(homeLines({ ...base, count: 0, hour: 7 })[0].text).toContain('おはよう');
    expect(homeLines({ ...base, count: 0, hour: 19 })[0].text).toContain('こんばんは');
    expect(homeLines({ ...base, count: 0, hour: 1 })[0].text).toContain('おつかれさま');
  });

  it('不足している栄養素の残りの量と、おすすめの食品を伝える', () => {
    const [first] = homeLines({ ...base, recommended: { name: 'キウイ', reason: { key: 'vitC' } } });
    expect(first.text).toContain('ビタミンCが、あと80mg');
    expect(first.text).toContain('キウイ');
  });

  it('不足がなければほめる', () => {
    expect(homeLines(base)[0].mood).toBe('happy');
  });

  it('とりすぎの注意を、おすすめより先に話す', () => {
    const lines = homeLines({ ...base, totals: { ...totals, salt: 9 }, burden: { sugar: 0, caffeine: 500, alcohol: 0 }, recommended: { name: 'キウイ', reason: { key: 'vitC' } } });
    expect(lines[0].text).toContain('カフェイン');
    expect(lines[1].text).toContain('塩分');
    expect(lines[2].text).toContain('キウイ');
  });

  it('過去の日は、その日のまとめだけを話す', () => {
    const lines = homeLines({ ...base, isToday: false });
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toContain('1,200kcal');
  });

  it('すべてのせりふの表情に、対応する絵がある', () => {
    for (const l of [...HOME_TIPS, ...Object.values(PAGE_HINTS), ...TOUR]) expect(MOODS).toContain(l.mood);
  });
});
