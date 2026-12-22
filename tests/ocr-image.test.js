import { describe, expect, it } from 'vitest';
import { adaptiveThreshold, stretchContrast, unwrapCylinder } from '../js/ui/ocr.js';

describe('読み取り前の写真の下ごしらえ', () => {
  it('明るさのムラがあっても、まわりより暗い点だけ黒にする', () => {
    const w = 60;
    const h = 20;
    // 左は暗く右は明るい背景に、文字（もっと暗い点）を置く
    const g = new Uint8ClampedArray(w * h).map((_, i) => 80 + ((i % w) / w) * 150);
    g[10 * w + 5] = 20;
    g[10 * w + 55] = 150;
    const out = adaptiveThreshold(g, w, h, 15, 12);
    expect(out[10 * w + 5]).toBe(0);
    expect(out[10 * w + 55]).toBe(0);
    expect(out[2 * w + 30]).toBe(255); // 背景は白
  });
  it('コントラストを広げる', () => {
    const out = stretchContrast(new Uint8ClampedArray([100, 110, 120, 130, 140, 150, 160, 170, 180, 190]));
    expect(out[0]).toBe(0);
    expect(out[9]).toBe(255);
  });
  it('円筒の曲がりを伸ばすと横に長くなり、中央は変わらない', () => {
    const w = 101;
    const g = new Uint8ClampedArray(w).map((_, x) => (x === 50 ? 0 : 255));
    const { gray, width } = unwrapCylinder(g, w, 1);
    expect(width).toBe(Math.round((w * 1) / Math.sin(1)));
    const center = gray.indexOf(Math.min(...gray));
    expect(Math.abs(center - width / 2)).toBeLessThan(2);
  });
});
