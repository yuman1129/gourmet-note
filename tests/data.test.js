// 同梱データの整合性チェック
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';
import { parseCell } from '../scripts/convert-foods.mjs';

const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
const common = JSON.parse(readFileSync(new URL('../data/common-foods.json', import.meta.url)));
const menu = JSON.parse(readFileSync(new URL('../data/menu-items.json', import.meta.url)));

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

describe('common-foods.json の役割', () => {
  it('すべての食品に献立用の役割がある', () => {
    const roles = new Set(['staple', 'main', 'side', 'soup', 'fruit', 'dairy', 'snack', 'drink', 'set', 'seasoning']);
    for (const c of common.items) expect(roles.has(c.role), c.id).toBe(true);
  });
});

describe('menu-items.json', () => {
  it('材料の食品番号がすべて成分表に存在し、IDが重複しない', () => {
    const ids = new Set(foods.foods.map((f) => f.id));
    const menuIds = new Set();
    for (const m of menu.items) {
      expect(m.id.startsWith('menu:')).toBe(true);
      expect(menuIds.has(m.id)).toBe(false);
      menuIds.add(m.id);
      for (const p of [...(m.ingredients ?? []), ...(m.seasonings ?? [])]) expect(ids.has(p.foodId), `${m.id} ${p.foodId}`).toBe(true);
    }
  });

  it('お店の商品は、お店の一覧にある名前を使い、名前に「風」をつけて公式の値でないことを示す', () => {
    const shopItems = menu.items.filter((m) => m.shop);
    expect(shopItems.length).toBeGreaterThan(0);
    for (const m of shopItems) {
      expect(menu.shops).toContain(m.shop);
      expect(m.name, m.id).toContain('風');
    }
  });

  it('成分表示の値で持つ品目は、エネルギーとPFCの計算が大きくずれない', () => {
    for (const m of menu.items.filter((x) => x.nutrition)) {
      const { energy, protein, fat, carbs } = m.nutrition;
      const alcohol = m.extras?.alcohol ?? 0;
      const calc = protein * 4 + fat * 9 + carbs * 4 + alcohol * 7;
      expect(Math.abs(calc - energy), m.id).toBeLessThanOrEqual(Math.max(15, energy * 0.15));
    }
  });

  it('飲み物・お菓子は商品名（別名）で探せる', () => {
    const aliases = menu.items.filter((m) => m.category === '飲み物' || m.category === 'お菓子').flatMap((m) => m.aliases);
    for (const name of ['レッドブル', 'モンスター', 'ZONe', 'ザバス', 'ストロングゼロ', 'じゃがりこ', 'ガリガリ君']) expect(aliases).toContain(name);
  });

  it('カップ麺は商品名（別名）で探せる', () => {
    const aliases = menu.items.filter((m) => m.category === 'カップ麺').flatMap((m) => m.aliases);
    for (const name of ['カップヌードル', 'どん兵衛', '赤いきつね', 'ペヤング', 'UFO']) expect(aliases).toContain(name);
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
