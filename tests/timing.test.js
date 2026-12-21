import { describe, expect, it } from 'vitest';
import { formatDuration, formatMinutes, mealEvents, minutesSinceLast } from '../js/domain/timing.js';

const e = (eatenAt, energy, protein = 10, type = 'food') => ({ eatenAt, ref: { type }, energy, protein });
const nutrientsOf = (x) => ({ energy: x.energy, protein: x.protein });

describe('食事の時間', () => {
  it('30分以内の記録は1回の食事にまとめ、間隔を出す', () => {
    const events = mealEvents([e('12:40', 200), e('07:30', 400), e('12:30', 600), e('19:00', 700), e('10:00', 0, 0, 'water'), e(undefined, 100)], nutrientsOf);
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ start: 450, gap: null, energy: 400 });
    expect(events[1]).toMatchObject({ start: 750, end: 760, energy: 800, protein: 20, gap: 300 });
    expect(events[2].gap).toBe(19 * 60 - 760);
  });
  it('最後に食べてからの時間', () => {
    const events = mealEvents([e('12:00', 500)], nutrientsOf);
    expect(minutesSinceLast(events, 15 * 60)).toBe(180);
    expect(minutesSinceLast(events, 11 * 60)).toBeNull();
    expect(minutesSinceLast([], 600)).toBeNull();
  });
  it('表示', () => {
    expect(formatMinutes(450)).toBe('07:30');
    expect(formatDuration(45)).toBe('45分');
    expect(formatDuration(120)).toBe('2時間');
    expect(formatDuration(150)).toBe('2時間30分');
  });
});
