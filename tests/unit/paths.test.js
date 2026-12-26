import { describe, expect, it } from 'vitest';
import { CirclePaths, Paths, glideLeans, linkNotes } from '../../src/render/paths.js';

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

describe('pulse', () => {
  const circle = new CirclePaths();
  circle.layout({ centerX: 720, centerY: 480, radius: 280, birth: 40, ring: 20 });
  const on = (lane, u) => ({ ...circle.at(lane, u, { x: 0, y: 0 }) });
  const radius = (p) => Math.hypot(p.x - 720, p.y - 480);

  it('puts D, F, J and K on the diagonals, upper left round to upper right', () => {
    const side = [0, 1, 2, 3].map((lane) => on(lane, 1)).map((p) => [Math.sign(p.x - 720), Math.sign(p.y - 480)]);
    expect(side).toEqual([[-1, -1], [-1, 1], [1, 1], [1, -1]]);
    for (let lane = 0; lane < 4; lane += 1) expect(radius(on(lane, 1))).toBeCloseTo(280, 6);
  });

  it('sends notes straight out from the centre', () => {
    for (let lane = 0; lane < 4; lane += 1) {
      expect(radius(on(lane, 0))).toBeCloseTo(40, 6);
      let last = 0;
      for (let u = 0; u <= 1.2; u += 0.1) {
        const p = on(lane, u);
        expect(radius(p)).toBeGreaterThanOrEqual(last);
        last = radius(p);
        const out = circle.heading(lane, { x: 0, y: 0 });
        expect((p.x - 720) * out.y - (p.y - 480) * out.x).toBeCloseTo(0, 6);
      }
    }
  });

  it('ties neighbours the short way round, including the first and last lanes', () => {
    const middle = on(circle.between(0, 3, 0.5), 1);
    expect(middle.x).toBeCloseTo(720, 6);
    expect(middle.y).toBeCloseTo(200, 6);
    expect(circle.between(3, 0, 1)).toBe(4);
    expect(on(4, 1).x).toBeCloseTo(on(0, 1).x, 6);
    expect(circle.between(1, 2, 0.5)).toBe(1.5);
  });

  it('ends its strings where the target ring begins', () => {
    expect(280 - radius(on(1, circle.rim))).toBeCloseTo(20, 6);
  });

  it('points across toward the next lane', () => {
    for (let lane = 0; lane < 4; lane += 1) {
      const way = circle.across(lane, { x: 0, y: 0 });
      const here = on(lane, 1);
      const next = on(lane + 0.01, 1);
      expect((next.x - here.x) * way.x + (next.y - here.y) * way.y).toBeGreaterThan(0);
    }
  });
});

describe('the lean of a glide', () => {
  it('points at the next lane of its run, and the last keeps the direction', () => {
    const run = (glide, lanes, from) => lanes.map((lane, i) => ({ time: from + i * 0.3, lane, duration: 0, glide }));
    expect([...glideLeans([...run(1, [0, 1, 2], 0), ...run(0, [3], 2), ...run(2, [3, 2, 1], 3)])]).toEqual([1, 1, 1, 0, -1, -1, -1]);
  });
});
