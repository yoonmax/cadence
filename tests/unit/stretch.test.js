import { describe, expect, it } from 'vitest';
import { stretch } from '../../src/audio/stretch.js';

const SR = 48000;
const tone = (seconds, hz) => Float32Array.from({ length: seconds * SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR));
const crossings = (x) => x.reduce((n, v, i) => n + (i > 0 && x[i - 1] < 0 && v >= 0 ? 1 : 0), 0);

describe('slowing music down', () => {
  it.each([0.5, 0.6, 0.75, 0.9])('keeps the pitch and changes the length at %s speed', (rate) => {
    const [out] = stretch([tone(2, 440)], SR, rate);
    expect(out.length / SR).toBeCloseTo(2 / rate, 3);
    const middle = out.subarray(SR * 0.3, SR * 1.3);
    expect(Math.abs(crossings(middle) - 440)).toBeLessThanOrEqual(3);
  });

  it('stays as loud, without gaps between the pieces', () => {
    const [out] = stretch([tone(2, 330)], SR, 0.6);
    for (let at = 0.1; at < 3; at += 0.02) {
      const part = out.subarray(at * SR, (at + 0.01) * SR);
      expect(Math.max(...part.map(Math.abs))).toBeGreaterThan(0.36);
      expect(Math.max(...part.map(Math.abs))).toBeLessThan(0.56);
    }
  });

  it.each([0.5, 0.75])('puts every attack where the slower clock expects it at %s speed', (rate) => {
    const hits = [0.5, 1.1, 1.75, 2.6, 3.3];
    const clicks = Float32Array.from({ length: SR * 4 }, (_, i) => hits.reduce((sum, at) => {
      const since = i / SR - at;
      return sum + (since < 0 ? 0 : Math.exp(-since * 60) * Math.sin(2 * Math.PI * 900 * since));
    }, 0));
    const [out] = stretch([clicks], SR, rate);
    for (const at of hits) {
      const from = Math.round((at / rate - 0.06) * SR);
      const heard = out.subarray(from, from + Math.round(0.14 * SR)).findIndex((v) => Math.abs(v) > 0.3);
      expect(heard).toBeGreaterThanOrEqual(0);
      expect(Math.abs((from + heard) / SR - at / rate)).toBeLessThan(0.022);
    }
  });

  it('treats both sides alike', () => {
    const [left, right] = stretch([tone(1, 500), tone(1, 500)], SR, 0.7);
    expect(left).toEqual(right);
  });
});
