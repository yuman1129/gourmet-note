import { describe, expect, it } from 'vitest';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';
import { planDay } from '../js/domain/planner.js';
import { ADVICE, topSources } from '../js/domain/advice.js';

const vec = (o) => NUTRIENT_KEYS.map((k) => o[k] ?? 0);
const targets = { energy: 2000, protein: 60, fat: 60, carbs: 280, fiber: 20, salt: 7, calcium: 700, iron: 7, vitA: 800, vitD: 9, vitB1: 1.1, vitB2: 1.6, vitC: 100 };
const c = (id, role, o, genres = ['和食'], meals = ['breakfast', 'lunch', 'dinner']) => ({ id, name: id, role, genres, meals, portion: '1人前', vector: vec(o) });
const candidates = [
  c('rice', 'staple', { energy: 234, protein: 4 }, ['和食', '洋食']),
  c('toast', 'staple', { energy: 180, protein: 5, salt: 0.8 }, ['洋食'], ['breakfast']),
  c('egg', 'main', { energy: 70, protein: 6, vitD: 2, vitB2: 0.2 }, ['洋食'], ['breakfast']),
  c('pork', 'main', { energy: 250, protein: 20, vitB1: 0.7 }),
  c('salmon', 'main', { energy: 130, protein: 18, vitD: 25 }),
  c('natto', 'main', { energy: 90, protein: 7, iron: 1.5 }, ['和食'], ['breakfast']),
  c('spinach', 'side', { energy: 16, iron: 0.6, vitA: 300, vitC: 13 }),
  c('broccoli', 'side', { energy: 20, vitC: 50, fiber: 3 }, ['洋食']),
  c('salad', 'side', { energy: 50, vitC: 20, fiber: 2 }, ['洋食']),
  c('tonjiru', 'soup', { energy: 100, salt: 2, fiber: 2 }),
  c('oyakodon', 'onedish', { energy: 560, protein: 18, salt: 1.7 }, ['和食'], ['lunch']),
  c('curry', 'onedish', { energy: 620, protein: 9, salt: 3.4 }, ['洋食'], ['lunch', 'dinner']),
  c('hamburg', 'main', { energy: 330, protein: 19, salt: 2.3 }, ['洋食'], ['lunch', 'dinner']),
];

describe('planDay', () => {
  const plan = planDay(targets, candidates, { genre: '和食' });
  it('朝・昼・夕の3食を組み立て、主菜は同じものを2回使わない', () => {
    expect(plan.meals.map((m) => m.meal)).toEqual(['breakfast', 'lunch', 'dinner']);
    const ids = plan.meals.flatMap((m) => m.items.filter((i) => i.role === 'main' || i.role === 'onedish').map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('選んだジャンルの料理だけを、その食事に合うものから選ぶ', () => {
    for (const m of plan.meals) {
      expect(m.genre).toBe('和食');
      for (const i of m.items) {
        expect(i.genres).toContain('和食');
        expect(i.meals).toContain(m.meal);
      }
    }
  });
  it('各食事は「主食＋主菜」か「一品料理」を必ず含む', () => {
    for (const m of plan.meals) {
      const hasStapleMain = m.items.some((i) => i.role === 'staple') && m.items.some((i) => i.role === 'main');
      expect(hasStapleMain || m.items.some((i) => i.role === 'onedish'), m.meal).toBe(true);
    }
  });
  it('おまかせでは1食の中でジャンルが混ざらない', () => {
    for (const m of planDay(targets, candidates).meals) {
      for (const i of m.items) expect(i.genres).toContain(m.genre);
    }
  });
  it('除外した料理は使わない', () => {
    const ids = planDay(targets, candidates, { genre: '和食', exclude: new Set(['salmon']) }).meals.flatMap((m) => m.items.map((i) => i.id));
    expect(ids).not.toContain('salmon');
  });
  it('合計は選んだ料理の合計と一致する', () => {
    const energy = plan.meals.flatMap((m) => m.items).reduce((s, i) => s + i.vector[0], 0);
    expect(plan.totals.energy).toBeCloseTo(energy);
  });
});

describe('planDay（実データ）', () => {
  it('すべてのジャンルで、3食とも献立ができる', async () => {
    const { readFileSync } = await import('node:fs');
    const { dishPerServing } = await import('../js/domain/calc.js');
    const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
    const byId = new Map(foods.foods.map((f) => [f.id, f]));
    const genre = JSON.parse(readFileSync(new URL('../data/genre-dishes.json', import.meta.url)));
    const dishes = genre.items.map((d) => ({ ...d, vector: dishPerServing(d, byId) }));
    for (const g of ['おまかせ', ...genre.genres]) {
      const p = planDay(targets, dishes, { genre: g });
      for (const m of p.meals) expect(m.items.length, `${g} ${m.meal}`).toBeGreaterThan(1);
    }
  });
});

describe('advice', () => {
  it('すべての栄養素にアドバイスがある', () => {
    for (const k of NUTRIENT_KEYS) expect(ADVICE[k]?.role, k).toBeTruthy();
  });
  it('多く含む順に返す', () => {
    expect(topSources('vitC', candidates, 2).map((x) => x.id)).toEqual(['broccoli', 'salad']);
  });
});
