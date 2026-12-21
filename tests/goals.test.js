import { describe, expect, it } from 'vitest';
import { computeTargets } from '../js/domain/dri.js';
import { applyGoal, householdSize, mealBudget } from '../js/domain/goals.js';
import { comboCost, lifestyleAdjust } from '../js/domain/planner.js';

const base = computeTargets({ age: 22, sex: 'male', weightKg: 63, activity: 1 });

describe('applyGoal', () => {
  it('健康（標準）は目標を変えない', () => {
    expect(applyGoal(base, 'health').targets).toEqual(base.targets);
  });
  it('筋トレはエネルギー1割増し、たんぱく質を体重×1.6g以上にする', () => {
    const t = applyGoal(base, 'muscle').targets;
    expect(t.energy).toBe(Math.round((base.targets.energy * 1.1) / 10) * 10);
    expect(t.protein).toBe(101);
    expect(t.carbs).toBeGreaterThan(base.targets.carbs);
  });
  it('やせたいはエネルギー15%減、ただし基礎代謝の1.2倍は下回らない', () => {
    const r = applyGoal(base, 'diet');
    expect(r.targets.energy).toBeLessThan(base.targets.energy);
    expect(r.targets.energy).toBeGreaterThanOrEqual(Math.round((base.meta.bmr * 1.2) / 10) * 10 - 10);
    expect(r.targets.protein).toBeGreaterThanOrEqual(63 * 1.2);
    expect(r.meta.goalEmphasis).toContain('fiber');
  });
  it('女性の体調は鉄・カルシウム・ビタミンDを重視する', () => {
    expect(applyGoal(base, 'women').meta.goalEmphasis).toEqual(['iron', 'calcium', 'vitD']);
  });
});

describe('家族構成と予算', () => {
  it('子どもは大人の0.7人分として数える', () => {
    expect(householdSize({ household: 'single' })).toBe(1);
    expect(householdSize({ household: 'family', adults: 2, children: 2 })).toBeCloseTo(3.4);
  });
  it('年収から1人1食の食費の目安を出す（未入力なら null）', () => {
    // 300万円 × 0.78 × 0.15 ÷ 12 ÷ 90 ≒ 325円
    expect(mealBudget({ incomeMan: 300, household: 'single' })).toBe(330);
    expect(mealBudget({ incomeMan: 300, household: 'couple' })).toBe(160);
    expect(mealBudget({})).toBeNull();
  });
  it('予算オーバー・辛い料理（子どもあり）・かたい料理（高齢）を減点する', () => {
    const cheap = [{ cost: 200, minutes: 10, kid: true, soft: true }];
    const pricey = [{ cost: 600, minutes: 10, kid: true, soft: true }];
    expect(lifestyleAdjust(pricey, { budget: 300 })).toBeLessThan(lifestyleAdjust(cheap, { budget: 300 }));
    const spicy = [{ cost: 200, spicy: true }];
    expect(lifestyleAdjust(spicy, { household: 'family', children: 1 })).toBeLessThan(lifestyleAdjust(cheap, { household: 'family', children: 1 }));
    expect(lifestyleAdjust([{ cost: 200, soft: false }], { household: 'elderly' })).toBeLessThan(lifestyleAdjust(cheap, { household: 'elderly' }));
  });
  it('大盛りの主食は値段も1.5倍で数える', () => {
    expect(comboCost([{ cost: 40, servings: 1.5 }, { cost: 180 }])).toBe(240);
  });
});
