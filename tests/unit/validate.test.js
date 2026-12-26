import { describe, expect, it } from 'vitest';
import { check, repair } from '../../src/workshop/validate.js';

const note = (time, lane, more = {}) => ({ time, lane, duration: 0, chord: 0, ...more });
const kinds = (notes, options) => check({ notes }, options).map((p) => p.kind);

describe('checking a chart', () => {
  it('has nothing to say about a sound one', () => {
    const notes = [note(1, 0), note(1, 2), note(1.5, 1, { duration: 1 }), note(2, 2), note(3, 1)];
    expect(check({ notes }, { duration: 10 })).toEqual([]);
  });

  it.each([
    ['overlap', [note(1, 0), note(1.01, 0)]],
    ['inside-hold', [note(1, 0, { duration: 2 }), note(2, 0)]],
    ['too-close', [note(1, 0), note(1.08, 0)]],
    ['too-close', [note(1, 0, { duration: 0.5 }), note(1.55, 0)]],
    ['outside', [note(-0.5, 0)]],
    ['outside', [note(9.9, 0, { duration: 1 })]],
    ['outside', [note(11, 0)]],
    ['outside', [note(1, 4)]],
    ['outside', [note(Number.NaN, 0)]],
    ['three', [note(1, 0), note(1, 1), note(1, 2)]],
    ['partner', [note(1, 0, { chord: 1 })]],
    ['partner', [note(1, 0, { chord: 1 }), note(1.5, 2, { chord: 1 })]],
  ])('reports %s', (kind, notes) => {
    expect(kinds(notes, { duration: 10 })).toContain(kind);
  });

  it('says where, in plain lowercase words', () => {
    const [found] = check({ notes: [note(1, 0), { ...note(65.5, 2), id: 7 }, note(65.52, 2)] }, { duration: 100 });
    expect(found).toMatchObject({ kind: 'overlap', index: 2, time: 65.52 });
    expect(found.text).toBe('two notes on top of each other on key 3 at 1:05.52');
    const [outside] = check({ notes: [{ ...note(12, 0), id: 4 }] }, { duration: 10 });
    expect(outside.id).toBe(4);
    expect(outside.text).toBe(outside.text.toLowerCase());
  });

  it('finds problems whatever order the notes are in', () => {
    expect(check({ notes: [note(2, 0), note(1, 0, { duration: 3 })] })).toMatchObject([{ kind: 'inside-hold', index: 0 }]);
  });
});

describe('mending a chart', () => {
  it('removes what cannot stand and shortens what overlaps', () => {
    const chart = { stars: 3, notes: [
      note(-1, 0), note(1, 0), note(1.01, 0), note(2, 1, { duration: 2 }), note(3, 1), note(4, 0), note(4, 1), note(4, 2),
      note(5, 3, { chord: 9 }), note(9.5, 2, { duration: 3 }), note(20, 0),
    ] };
    const { chart: mended, fixed, left } = repair(chart, { duration: 10 });
    expect(left).toEqual([]);
    expect(fixed).toBeGreaterThan(5);
    expect(mended.stars).toBe(3);
    expect(mended.notes.map((n) => n.time)).toEqual([1, 2, 3, 4, 4, 5, 9.5]);
    expect(mended.notes[1].duration).toBeCloseTo(0.89, 2);
    expect(mended.notes[5].chord).toBe(0);
    expect(mended.notes[6].duration).toBeCloseTo(0.5, 3);
    expect(chart.notes[3].duration).toBe(2);
  });

  it('leaves a matter of taste to the author', () => {
    const { fixed, left } = repair({ notes: [note(1, 0), note(1.08, 0)] });
    expect(fixed).toBe(0);
    expect(left).toMatchObject([{ kind: 'too-close' }]);
  });
});
