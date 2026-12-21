// 同梱データの整合性チェック
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';
import { parseCell } from '../scripts/convert-foods.mjs';

const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
const common = JSON.parse(readFileSync(new URL('../data/common-foods.json', import.meta.url)));

describe('foods.json', () => {
  it('成分表（八訂）増補2023年の2,538食品がそろっている', () => {
    expect(foods.foods).toHaveLength(2538);
    expect(foods.keys).toEqual(NUTRIENT_KEYS);
  });
  it('精白米ごはん（01088）が100gあたり156kcal', () => {
    const rice = foods.foods.find((f) => f.id === '01088');
    expect(rice.n).toContain('精白米');
    expect(rice.v[0]).toBe(156);
  });
});

describe('common-foods.json', () => {
  it('すべての食品番号が成分表に存在し、目安量が正の数', () => {
    const ids = new Set(foods.foods.map((f) => f.id));
    for (const c of common.items) {
      expect(ids.has(c.id), c.id).toBe(true);
      expect(c.grams).toBeGreaterThan(0);
    }
  });
});

describe('parseCell', () => {
  it('成分表の記号を数値に変換する', () => {
    expect(parseCell('(1.2)')).toBe(1.2);
    expect(parseCell('Tr')).toBe(0);
    expect(parseCell('(0)')).toBe(0);
    expect(parseCell('-')).toBeNull();
    expect(parseCell(3)).toBe(3);
  });
});
