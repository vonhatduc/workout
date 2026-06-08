import { epleyOneRepMax } from './one-rep-max.util';

describe('epleyOneRepMax (Epley 1RM)', () => {
  it('computes weight × (1 + reps/30), rounded to 2dp', () => {
    // 100 × (1 + 5/30) = 116.6667 -> 116.67
    expect(epleyOneRepMax(100, 5)).toBe(116.67);
    // 102.06 × (1 + 3/30) = 112.266 -> 112.27
    expect(epleyOneRepMax(102.06, 3)).toBe(112.27);
  });

  it('returns the weight itself for a single rep (1 + 1/30 ≈ 1.033)', () => {
    // 200 × (1 + 1/30) = 206.6667 -> 206.67
    expect(epleyOneRepMax(200, 1)).toBe(206.67);
  });
});
