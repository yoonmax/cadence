import { describe, expect, it } from 'vitest';
import { Paths, linkNotes } from '../../src/render/paths.js';

const paths = new Paths();
paths.layout({ centerX: 640, pitch: 172, top: 92, bottom: 590, ring: 22 });
const at = (lane, u) => ({ ...paths.at(lane, u, { x: 0, y: 0 }) });
const note = (time, lane, duration = 0, glide = 0) => ({ time, lane, duration, glide });

describe('lanes', () => {
  it('end above their keys and stay straight and apart on the way', () => {
    for (let lane = 0; lane < 4; lane += 1) {
      const near = at(lane, 1);
      const far = at(lane, 0);
      expect(near.x).toBeCloseTo(640 + (lane - 1.5) * 172, 6);
      for (let u = 0.1; u < 1; u += 0.1) {
        const p = at(lane, u);
        const t = (p.y - far.y) / (near.y - far.y);
        expect(p.x).toBeCloseTo(far.x + (near.x - far.x) * t, 6);
        if (lane) expect(p.x - at(lane - 1, u).x).toBeGreaterThan(125);
      }
    }
  });

  it('are defined beyond both ends', () => {
    expect(at(2, -0.4)).toEqual(at(2, 0));
    expect(at(2, 1.1).y).toBeGreaterThan(at(2, 1).y);
  });
});

describe('the thread between notes', () => {
  it('runs from the end of one note to the start of the next', () => {
    const [link] = linkNotes([note(1, 0, 0.6), note(2, 3)]);
    expect(link).toMatchObject({ start: 1.6, end: 2, from: 0, to: 3 });
  });

  it('joins chords through their closest keys, and leaves repeats and long rests alone', () => {
    expect(linkNotes([note(1, 0), note(1, 2), note(1.5, 3)])).toMatchObject([{ from: 2, to: 3 }]);
    expect(linkNotes([note(1, 1), note(1.5, 1)])).toHaveLength(0);
    expect(linkNotes([note(1, 0), note(6, 1)])).toHaveLength(0);
  });

  it('lets go before the next note is due', () => {
    for (const link of linkNotes([note(1, 0), note(1.1, 1), note(1.9, 0)])) expect(link.start + link.release).toBeLessThan(link.end);
  });
});
