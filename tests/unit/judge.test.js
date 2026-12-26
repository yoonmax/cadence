import { describe, expect, it } from 'vitest';
import { Judge, WINDOWS } from '../../src/game/judge.js';
import { Score, rankFor } from '../../src/game/score.js';

const note = (time, lane, duration = 0, extra = {}) => ({ time, lane, duration, tones: [], ...extra });
const only = (events, type) => events.filter((e) => e.type === type);

describe('timing windows', () => {
  const at = (delta) => only(new Judge([note(2, 0)]).press(0, 2 + delta), 'hit')[0]?.grade;
  it('grades by distance from the beat, early and late alike', () => {
    expect(at(0)).toBe('perfect');
    expect(at(0.044)).toBe('perfect');
    expect(at(-0.044)).toBe('perfect');
    expect(at(0.06)).toBe('great');
    expect(at(-0.09)).toBe('great');
    expect(at(0.12)).toBe('good');
    expect(at(-0.149)).toBe('good');
  });
  it('ignores a press that is far too early and misses one that is too late', () => {
    const judge = new Judge([note(2, 0)]);
    expect(only(judge.press(0, 1.8), 'hit')).toHaveLength(0);
    expect(judge.isWaiting(0)).toBe(true);
    const late = judge.press(0, 2.16);
    expect(only(late, 'miss')).toHaveLength(1);
    expect(only(late, 'hit')).toHaveLength(0);
  });
  it('is configurable', () => {
    const strict = new Judge([note(2, 0)], { windows: { perfect: 0.01, great: 0.02, good: 0.03 } });
    expect(only(strict.press(0, 2.025), 'hit')[0].grade).toBe('good');
    const kind = new Judge([note(2, 0)], { leniency: 2 });
    expect(only(kind.press(0, 2.08), 'hit')[0].grade).toBe('perfect');
  });
});

describe('claiming notes', () => {
  it('never scores a note twice', () => {
    const judge = new Judge([note(1, 0)]);
    expect(only(judge.press(0, 1), 'hit')).toHaveLength(1);
    expect(only(judge.press(0, 1.02), 'hit')).toHaveLength(0);
    expect(judge.advance(5)).toHaveLength(0);
  });
  it('identifies the lane', () => {
    const judge = new Judge([note(1, 2)]);
    expect(judge.press(1, 1)).toEqual([{ type: 'stray', lane: 1, slip: true }]);
    expect(only(judge.press(2, 1.01), 'hit')[0].note.lane).toBe(2);
  });
  it('treats a press with nothing due as harmless', () => {
    expect(new Judge([note(9, 2)]).press(1, 1)[0].slip).toBe(false);
  });
  it('matches rapid repeats one to one', () => {
    const notes = [0, 1, 2, 3, 4, 5].map((i) => note(1 + i * 0.12, 1));
    const judge = new Judge(notes);
    const hits = notes.flatMap((n) => only(judge.press(1, n.time + 0.01), 'hit'));
    expect(hits.map((h) => h.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(hits.every((h) => h.grade === 'perfect')).toBe(true);
  });
  it('gives a late press to the following repeat when that is clearly closer', () => {
    const judge = new Judge([note(1, 0), note(1.14, 0)]);
    const events = judge.press(0, 1.13);
    expect(only(events, 'miss')[0].index).toBe(0);
    expect(only(events, 'hit')[0]).toMatchObject({ index: 1, grade: 'perfect' });
  });
});

describe('three quick taps on one key', () => {
  const triple = () => new Judge([note(1, 2), note(1.14, 2), note(1.28, 2)]);
  it('keeps the last two when the first is missed', () => {
    const judge = triple();
    const events = [1.15, 1.27].flatMap((t) => judge.press(2, t));
    expect(only(events, 'hit').map((e) => [e.index, e.grade])).toEqual([[1, 'perfect'], [2, 'perfect']]);
    expect(only(events, 'miss').map((e) => e.index)).toEqual([0]);
  });
  it('credits all three to hands that run 60 ms late or early', () => {
    for (const lean of [0.06, -0.06]) {
      const judge = triple();
      const hits = [1, 1.14, 1.28].flatMap((t) => only(judge.press(2, t + lean), 'hit'));
      expect(hits.map((e) => [e.index, e.grade])).toEqual([[0, 'great'], [1, 'great'], [2, 'great']]);
    }
  });
});

describe('chords', () => {
  it('judges each key of a chord on its own', () => {
    const judge = new Judge([note(1, 0, 0, { chord: 1 }), note(1, 3, 0, { chord: 1 })]);
    expect(only(judge.press(0, 0.99), 'hit')[0].grade).toBe('perfect');
    expect(only(judge.press(3, 1.07), 'hit')[0].grade).toBe('great');
    expect(judge.finished).toBe(true);
  });
  it('misses only the key that was not pressed', () => {
    const judge = new Judge([note(1, 0), note(1, 3)]);
    judge.press(0, 1);
    expect(only(judge.advance(1.2), 'miss').map((e) => e.note.lane)).toEqual([3]);
  });
});

describe('holds', () => {
  it('completes by itself while the key stays down', () => {
    const judge = new Judge([note(1, 0, 1)]);
    judge.press(0, 1);
    expect(judge.isHolding(0)).toBe(true);
    expect(judge.advance(1.9)).toHaveLength(0);
    expect(judge.advance(2.01)[0]).toMatchObject({ type: 'holdEnd', held: 1, clean: true });
  });
  it('accepts a slightly early release and measures a dropped one', () => {
    const near = new Judge([note(1, 0, 1)]);
    near.press(0, 1);
    expect(near.release(0, 1.85)[0]).toMatchObject({ held: 1, clean: true });
    const drop = new Judge([note(1, 0, 1)]);
    drop.press(0, 1);
    const end = drop.release(0, 1.4)[0];
    expect(end.clean).toBe(false);
    expect(end.held).toBeCloseTo(0.4);
  });
  it('forgives holds interrupted by a pause', () => {
    const judge = new Judge([note(1, 0, 1)]);
    judge.press(0, 1);
    expect(judge.suspend(1.2)[0]).toMatchObject({ held: 1, clean: true });
    expect(judge.finished).toBe(true);
  });
});

describe('scoring', () => {
  const play = (notes, presses) => {
    const judge = new Judge(notes);
    const score = new Score(notes.length);
    for (const [lane, time, release] of presses) {
      judge.press(lane, time).forEach((e) => score.apply(e));
      if (release) judge.release(lane, release).forEach((e) => score.apply(e));
    }
    judge.advance(99).forEach((e) => score.apply(e));
    return score.summary();
  };
  it('reaches exactly one million for a flawless run', () => {
    const run = play([note(1, 0), note(2, 1, 1), note(4, 2)], [[0, 1], [1, 2, 3], [2, 4]]);
    expect(run).toMatchObject({ score: 1000000, accuracy: 1, rank: 'S', maxCombo: 3, fullCombo: true });
  });
  it('counts combo up and resets it on a miss', () => {
    const run = play([note(1, 0), note(2, 0), note(3, 0), note(4, 0), note(5, 0)], [[0, 1], [0, 2], [0, 4], [0, 5]]);
    expect(run.maxCombo).toBe(2);
    expect(run.counts).toEqual({ perfect: 4, great: 0, good: 0, miss: 1 });
    expect(run.accuracy).toBeCloseTo(0.8);
  });
  it('charges for pressing the wrong key when a note is due', () => {
    const run = play([note(1, 0), note(2, 0)], [[1, 1], [0, 1], [0, 2]]);
    expect(run.slips).toBe(1);
    expect(run.accuracy).toBeCloseTo(2 / 2.5);
  });
  it('makes mashing every key a poor strategy', () => {
    const notes = Array.from({ length: 20 }, (_, i) => note(1 + i, i % 4));
    const mash = notes.flatMap((n) => [0, 1, 2, 3].map((lane) => [lane, n.time]));
    expect(play(notes, mash).rank).toBe('C');
  });
  it('documents its rank thresholds', () => {
    expect([0.95, 0.88, 0.75, 0.74].map(rankFor)).toEqual(['S', 'A', 'B', 'C']);
    expect(WINDOWS).toEqual({ perfect: 0.045, great: 0.095, good: 0.15 });
  });
});

describe('part of a chart', () => {
  const notes = [note(1, 0), note(2, 0), note(3, 1), note(4, 1)];
  it('judges only the range and keeps the indexes of the whole', () => {
    const judge = new Judge(notes, { first: 1, end: 3 });
    expect([0, 1, 2, 3].map((i) => judge.isWaiting(i))).toEqual([false, true, true, false]);
    expect(only(judge.press(0, 2), 'hit')[0].index).toBe(1);
    expect(only(judge.advance(99), 'miss').map((e) => e.index)).toEqual([2]);
    expect(judge.finished).toBe(true);
  });
});

describe('the order events came due', () => {
  it('sorts a late look at several lanes by time', () => {
    const judge = new Judge([note(3, 0), note(1, 2), note(0.5, 1, 0.2)]);
    judge.press(1, 0.5);
    const events = judge.order(judge.advance(9), 9);
    expect(events.map((e) => [e.type, e.index])).toEqual([['holdEnd', 2], ['miss', 1], ['miss', 0]]);
  });
});
