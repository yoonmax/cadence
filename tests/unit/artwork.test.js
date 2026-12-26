import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KINDS, draw, painter, perform } from '../../src/render/artwork.js';
import { unpackSong } from '../../src/game/song.js';

const song = unpackSong(JSON.parse(readFileSync('public/audio/moonlight/song.json')));
song.id = 'moonlight';
song.palette = ['#B8D4F5', '#C8B8EF'];
const { notes } = song.charts.normal;

// A canvas that only writes down what it was asked to do.
function pad() {
  const calls = [];
  const gradient = () => ({ addColorStop: (...args) => calls.push(['stop', ...args]) });
  const ctx = new Proxy({}, {
    get: (target, name) => {
      if (name in target) return target[name];
      return (...args) => {
        calls.push([name, ...args.map((a) => (typeof a === 'number' ? Math.round(a * 1000) / 1000 : typeof a))]);
        return name.startsWith('create') ? gradient() : undefined;
      };
    },
    set: (target, name, value) => {
      target[name] = value;
      calls.push([`set ${String(name)}`, typeof value === 'object' ? 'object' : value]);
      return true;
    },
  });
  return { ctx, calls };
}

// A performance with a chosen lean and, now and then, a miss.
const performance = (lean, missEvery) => notes.flatMap((note, index) => {
  if (missEvery && index % missEvery === 2) return [{ type: 'miss', index, note }];
  const delta = lean * (((index * 37) % 11) - 5) / 5;
  const grade = Math.abs(delta) < 0.045 ? 'perfect' : 'great';
  const hit = { type: 'hit', index, note, delta, grade };
  return note.duration ? [hit, { type: 'holdEnd', index, note, held: 1 }] : [hit];
});

const render = (kind, events, extra = {}) => {
  const { ctx, calls } = pad();
  draw(ctx, { kind, events, song, width: 900, height: 900, ...extra });
  return JSON.stringify(calls);
};

describe('performance artwork', () => {
  it('reads judged events into one line per note', () => {
    const { rows } = perform(performance(0.02, 5), song);
    expect(rows).toHaveLength(notes.length);
    expect(rows.filter((r) => !r.hit).length).toBe(notes.filter((_, i) => i % 5 === 2).length);
    for (const row of rows) expect(row.pitch >= 0 && row.pitch <= 1 && row.t >= 0 && row.t <= 1).toBe(true);
  });

  for (const [kind] of KINDS) {
    it(`${kind}: the same replay gives the same picture, another gives another`, () => {
      const one = render(kind, performance(0.03, 9));
      expect(render(kind, performance(0.03, 9))).toBe(one);
      expect(render(kind, performance(0.06, 9))).not.toBe(one);
      expect(one).not.toContain('NaN');
      expect(one).not.toContain('null');
    });

    it(`${kind}: misses leave the picture thinner`, () => {
      expect(render(kind, performance(0.02, 3)).length).toBeLessThan(render(kind, performance(0.02, 0)).length);
    });

    it(`${kind}: grows with progress and ends where a single drawing would`, () => {
      const events = performance(0.02, 0);
      const early = render(kind, events, { progress: 0.25 });
      const whole = render(kind, events);
      expect(early.length).toBeLessThan(whole.length);
      const { ctx, calls } = pad();
      const drawing = painter(ctx, { kind, events, song, width: 900, height: 900 });
      for (const p of [0, 0.3, 0.6, 1]) drawing.to(p);
      // Only the saving and restoring around each step differs.
      const marks = (list) => list.filter(([name]) => ['stroke', 'fill', 'fillRect', 'arc', 'lineTo', 'moveTo'].includes(name));
      expect(JSON.stringify(marks(calls))).toBe(JSON.stringify(marks(JSON.parse(whole))));
    });
  }

  it('draws something even when nothing was played', () => {
    for (const [kind] of KINDS) expect(() => render(kind, [])).not.toThrow();
  });
});
