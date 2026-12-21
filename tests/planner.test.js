import { describe, expect, it } from 'vitest';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';
import { planDay } from '../js/domain/planner.js';
import { ADVICE, topSources } from '../js/domain/advice.js';

const vec = (o) => NUTRIENT_KEYS.map((k) => o[k] ?? 0);
const targets = { energy: 2000, protein: 60, fat: 60, carbs: 280, fiber: 20, salt: 7, calcium: 700, iron: 7, vitA: 800, vitD: 9, vitB1: 1.1, vitB2: 1.6, vitC: 100 };
const c = (id, role, o) => ({ id, name: id, role, portion: '1人前', vector: vec(o) });
const candidates = [
  c('01026', 'staple', { energy: 150, protein: 5 }),
  c('01088', 'staple', { energy: 234, protein: 4 }),
  c('egg', 'main', { energy: 70, protein: 6, vitD: 2, vitB2: 0.2 }),
  c('pork', 'main', { energy: 250, protein: 20, vitB1: 0.7 }),
  c('salmon', 'main', { energy: 130, protein: 18, vitD: 25 }),
  c('spinach', 'side', { energy: 16, iron: 0.6, vitA: 300, vitC: 13 }),
  c('broccoli', 'side', { energy: 20, vitC: 50, fiber: 3 }),
  c('milk', 'dairy', { energy: 120, calcium: 220, vitB2: 0.3 }),
  c('kiwi', 'fruit', { energy: 43, vitC: 60 }),
  c('tonjiru', 'soup', { energy: 100, salt: 2, fiber: 2 }),
];

describe('planDay', () => {
  const plan = planDay(targets, candidates);
  it('朝・昼・夕の3食を組み立て、主食以外は同じものを2回使わない', () => {
    expect(plan.meals.map((m) => m.meal)).toEqual(['breakfast', 'lunch', 'dinner']);
    const ids = plan.meals.flatMap((m) => m.items.filter((i) => i.role !== 'staple').map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('各食事に主食と主菜が入る', () => {
    for (const m of plan.meals) {
      expect(m.items.some((i) => i.role === 'staple')).toBe(true);
      expect(m.items.some((i) => i.role === 'main')).toBe(true);
    }
  });
  it('除外した食品は使わない', () => {
    const ids = planDay(targets, candidates, { exclude: new Set(['salmon']) }).meals.flatMap((m) => m.items.map((i) => i.id));
    expect(ids).not.toContain('salmon');
  });
  it('合計は選んだ食品の合計と一致する', () => {
    const energy = plan.meals.flatMap((m) => m.items).reduce((s, i) => s + i.vector[0], 0);
    expect(plan.totals.energy).toBeCloseTo(energy);
  });
});

describe('advice', () => {
  it('すべての栄養素にアドバイスがある', () => {
    for (const k of NUTRIENT_KEYS) expect(ADVICE[k]?.role, k).toBeTruthy();
  });
  it('多く含む順に返す', () => {
    expect(topSources('vitC', candidates, 2).map((x) => x.id)).toEqual(['kiwi', 'broccoli']);
  });
});
