import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Endless, MARATHONS, RECENT_GAP, Run, bestRun, marathonFor, recordRun } from '../../src/game/runs.js';
import { Store } from '../../src/store.js';

const library = JSON.parse(readFileSync(new URL('../../public/audio/library.json', import.meta.url))).songs;
const entry = (id) => library.find((s) => s.id === id);
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
const summary = (score, accuracy = 0.9, total = 100) => ({ score, accuracy, total, maxCombo: 40, fullCombo: accuracy === 1, counts: { perfect: 80, great: 10, good: 5, miss: 5 } });

describe('marathons', () => {
  it('offers sets made of pieces that are always there, with their true length', () => {
    expect(MARATHONS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(MARATHONS.map((m) => m.id)).size).toBe(MARATHONS.length);
    for (const set of MARATHONS) {
      expect(set.songs.length).toBeGreaterThanOrEqual(3);
      for (const id of set.songs) expect(entry(id), id).toBeTruthy();
      expect(set.songs.some((id) => entry(id).recording)).toBe(false);
      const seconds = set.songs.reduce((sum, id) => sum + entry(id).duration, 0);
      expect(Math.abs(set.seconds - seconds)).toBeLessThan(1);
      expect(set.line).toContain(`about ${Math.round(seconds / 60)} minutes`);
    }
    expect(marathonFor('nothing')).toBeNull();
    expect(() => new Run({ kind: 'marathon', id: 'nothing', level: 'easy' })).toThrow();
  });

  it('walks through a set and keeps the best finished one per level', () => {
    const store = new Store(memory());
    const run = new Run({ kind: 'marathon', id: 'first-light', level: 'normal' });
    expect(run.next).toBe('gymnopedie');
    run.add(entry(run.next), summary(500000, 1, 100));
    expect(recordRun(store, run, 1)).toBe(false);
    while (run.next) run.add(entry(run.next), summary(800000, 0.8, 300));
    expect(run.done).toBe(true);
    expect(run.totals).toMatchObject({ pieces: 4, score: 2900000, maxCombo: 40, fullCombos: 1, counts: { perfect: 320, miss: 20 } });
    expect(run.totals.accuracy).toBeCloseTo(0.82, 9);
    expect(recordRun(store, run, 2)).toBe(true);
    expect(recordRun(store, run, 3)).toBe(false);
    expect(bestRun(store, 'marathon', 'first-light', 'normal')).toMatchObject({ score: 2900000, date: 2 });
    expect(bestRun(store, 'marathon', 'first-light', 'hard')).toBeNull();
    expect(new Store(store.storage).runs.marathon['first-light'].normal.pieces).toBe(4);
  });

  it('keeps an endless run of any length', () => {
    const store = new Store(memory());
    const run = new Run({ kind: 'endless', level: 'easy' });
    expect(recordRun(store, run)).toBe(false);
    run.add(entry('winter'), summary(700000));
    expect(run.next).toBeNull();
    expect(run.done).toBe(false);
    expect(recordRun(store, run, 9)).toBe(true);
    expect(store.runs.endless.easy).toMatchObject({ score: 700000, pieces: 1 });
  });
});

describe('the endless order', () => {
  const order = (seed, count, level = 'normal') => {
    const endless = new Endless(library, { level, seed });
    return Array.from({ length: count }, () => endless.next());
  };

  it('is the same for the same seed, whatever order the library came in', () => {
    const ids = order(7, 30).map((s) => s.id);
    expect(order(7, 30).map((s) => s.id)).toEqual(ids);
    expect(order(8, 30).map((s) => s.id)).not.toEqual(ids);
    const shuffled = new Endless([...library].reverse(), { seed: 7 });
    expect(Array.from({ length: 30 }, () => shuffled.next().id)).toEqual(ids);
  });

  it('never repeats within the last eight', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      const ids = order(seed, 200).map((s) => s.id);
      ids.forEach((id, i) => expect(ids.slice(Math.max(0, i - RECENT_GAP), i)).not.toContain(id));
    }
  });

  it('starts gently and climbs', () => {
    const mean = (songs) => songs.reduce((n, s) => n + s.stars.normal, 0) / songs.length;
    let start = 0;
    let later = 0;
    for (let seed = 0; seed < 20; seed += 1) {
      const songs = order(seed, 30);
      start += mean(songs.slice(0, 4)) / 20;
      later += mean(songs.slice(20)) / 20;
    }
    expect(start).toBeLessThan(4);
    expect(later - start).toBeGreaterThan(2);
  });

  it('copes with a very small shelf', () => {
    const few = new Endless(library.slice(0, 3), { seed: 1 });
    const ids = Array.from({ length: 12 }, () => few.next().id);
    ids.forEach((id, i) => i && expect(id).not.toBe(ids[i - 1]));
    expect(new Endless([library[0]], { seed: 1 }).next()).toBe(library[0]);
    expect(new Endless([], { seed: 1 }).next()).toBeNull();
  });
});
