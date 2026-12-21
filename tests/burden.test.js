import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BURDEN_LIMITS, burdenStatus, burdenTotals } from '../js/domain/burden.js';
import { fluidIntake } from '../js/domain/calc.js';

const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
const common = JSON.parse(readFileSync(new URL('../data/common-foods.json', import.meta.url))).items;
const menu = JSON.parse(readFileSync(new URL('../data/menu-items.json', import.meta.url))).items;
const foodsById = new Map(foods.foods.map((f) => [f.id, f]));
const dishesById = new Map(menu.map((d) => [d.id, d]));
const ctx = { foodsById, dishesById, commonFor: (e) => common.find((c) => c.id === e.ref.id && c.name === e.label) ?? common.find((c) => c.id === e.ref.id) };

describe('burdenTotals', () => {
  it('エナジードリンク・コーラ・ビールの糖質、カフェイン、アルコールを合計する', () => {
    const entries = [
      { ref: { type: 'dish', id: 'menu:energy-355' }, servings: 1 },
      { ref: { type: 'food', id: '16053' }, grams: 500, label: 'コーラ' },
      { ref: { type: 'food', id: '16006' }, grams: 700, label: 'ビール' },
    ];
    const b = burdenTotals(entries, ctx);
    expect(b.caffeine).toBe(130 + 50);
    expect(b.alcohol).toBe(28);
    // エナジードリンク 40.5g ＋ コーラ 500g ぶんの炭水化物
    expect(b.sugar).toBeCloseTo(40.5 + (foodsById.get('16053').v[3] * 5), 0);
  });

  it('ごはんや無糖のお茶は糖質・カフェインの負担に数えない（お茶のカフェインは数える）', () => {
    const b = burdenTotals([
      { ref: { type: 'food', id: '01088' }, grams: 150, label: 'ごはん' },
      { ref: { type: 'food', id: '16037' }, grams: 500, label: '緑茶（ペットボトル）' },
      { ref: { type: 'water' }, ml: 500 },
    ], ctx);
    expect(b).toEqual({ sugar: 0, caffeine: 100, alcohol: 0 });
  });

  it('目安に対する状態を返す', () => {
    expect(burdenStatus(10, BURDEN_LIMITS.sugar.limit)).toBe('good');
    expect(burdenStatus(20, 25)).toBe('warn');
    expect(burdenStatus(25, 25)).toBe('bad');
  });

  it('エナジードリンクは水分量にも入る', () => {
    expect(fluidIntake([{ ref: { type: 'dish', id: 'menu:energy-500' }, servings: 1 }], () => false, dishesById)).toBe(500);
  });
});
