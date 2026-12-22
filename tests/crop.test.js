import { describe, expect, it } from 'vitest';
import { toSourceRect } from '../js/ui/crop.js';

describe('切り取りの四角', () => {
  it('表示上の四角を元の写真の座標に直す（逆向きになぞっても同じ）', () => {
    expect(toSourceRect({ x0: 300, y0: 400, x1: 100, y1: 100 }, 500, 500, 3000, 3000)).toEqual({ x: 600, y: 600, w: 1200, h: 1800 });
  });
  it('はみ出した分は写真の端で止め、小さすぎる四角は「全体」とみなす', () => {
    expect(toSourceRect({ x0: -50, y0: 0, x1: 100, y1: 600 }, 500, 500, 1000, 1000)).toEqual({ x: 0, y: 0, w: 200, h: 1000 });
    expect(toSourceRect({ x0: 10, y0: 10, x1: 20, y1: 20 }, 500, 500, 1000, 1000)).toBeNull();
    expect(toSourceRect(null, 500, 500, 1000, 1000)).toBeNull();
  });
});
