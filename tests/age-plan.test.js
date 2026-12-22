import { describe, expect, it } from 'vitest';
import { agePlan } from '../js/domain/age-plan.js';

describe('年代ごとの食事管理の方針', () => {
  it('年齢から方針を1つ選ぶ', () => {
    expect(agePlan(22).name).toBe('からだづくり');
    expect(agePlan(55)).toMatchObject({ group: '50〜64歳', name: '生活習慣病の予防' });
    expect(agePlan(70).focus).toContain('protein');
    expect(agePlan(90).name).toBe('低栄養の予防');
  });
});
