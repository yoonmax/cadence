import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS, MASTERY, challengeDone, completion, daily, history, isUnlocked, mastery, recordPerformance, settle, stats, unlockProgress, weekly,
} from '../../src/data/progress.js';
import { scoreKey } from '../../src/game/replay.js';
import { COSMETICS } from '../../src/look/registry.js';
import { Store } from '../../src/store.js';

const library = JSON.parse(readFileSync(new URL('../../public/audio/library.json', import.meta.url))).songs;
const entry = (id) => library.find((s) => s.id === id);
const memory = (start) => {
  const map = new Map(start ? [['cadence.v1', JSON.stringify(start)]] : []);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
const fresh = (saved) => new Store(memory(saved));

const result = (over = {}) => {
  const total = over.total ?? 100;
  const miss = over.miss ?? 0;
  const accuracy = over.accuracy ?? 0.9;
  return {
    score: Math.round(accuracy * 1e6), accuracy, rank: accuracy >= 0.95 ? 'S' : accuracy >= 0.88 ? 'A' : accuracy >= 0.75 ? 'B' : 'C',
    maxCombo: over.maxCombo ?? (miss ? 40 : total), total, slips: 0, fullCombo: !miss, meanOffset: over.meanOffset ?? 0.02,
    counts: { perfect: over.perfect ?? Math.round((total - miss) * 0.5), great: total - miss - (over.perfect ?? Math.round((total - miss) * 0.5)), good: 0, miss },
    ...(over.fell === undefined ? {} : { fell: over.fell, health: over.fell ? 0 : 0.5 }),
  };
};
const NOON = new Date(2026, 11, 26, 12).getTime();
const day = (n) => NOON + n * 86400000;
const play = (store, id, level, over = {}, extra = {}) => recordPerformance(store, {
  entry: entry(id), level, summary: result(over), seconds: 100, date: NOON, ...extra,
});
const ids = (items) => items.map((u) => `${u.kind}:${u.id}`);

describe('unlocking', () => {
  it('gives everything without a rule to everyone, and nothing unknown', () => {
    const store = fresh();
    for (const [kind, items] of Object.entries(COSMETICS)) {
      for (const item of items) expect(isUnlocked(store, kind, item.id)).toBe(!item.earn);
    }
    expect(isUnlocked(store, 'env', 'nowhere')).toBe(false);
    expect(Object.values(COSMETICS).map((items) => items.filter((i) => !i.earn).length).every((n) => n >= 4)).toBe(true);
  });

  it('counts bests an existing player already has', () => {
    const best = { score: 9, accuracy: 0.96, rank: 'S', maxCombo: 210, fullCombo: true };
    const store = fresh({ version: 2, charts: 2, best: { winter: { easy: best }, moonlight: { hard: best }, nocturne: { normal: best } } });
    expect(isUnlocked(store, 'env', 'hyperspace')).toBe(true);
    expect(isUnlocked(store, 'env', 'singularity')).toBe(true);
    expect(isUnlocked(store, 'keys', 'holographic')).toBe(true);
    expect(isUnlocked(store, 'env', 'event-horizon')).toBe(true);
    expect(isUnlocked(store, 'keys', 'chrome')).toBe(false);
    expect(unlockProgress(store, 'keys', 'chrome')).toMatchObject({ have: 3, need: 5 });
    expect(unlockProgress(store, 'keys', 'frosted')).toBeNull();
    settle(store);
    expect(store.progress.unlocked['env:hyperspace']).toBeTruthy();
    expect(store.progress.achievements).toMatchObject({ 'in-the-flow': expect.any(Number), 'clear-as-glass': expect.any(Number) });
    // Already known, so the next performance announces only what is new.
    const next = play(store, 'ode-to-joy', 'easy', { accuracy: 0.8, miss: 3 });
    expect(ids(next.unlocked)).not.toContain('env:hyperspace');
    expect(next.achievements).toEqual([]);
  });

  it('announces what a first performance earns even when the app recorded it first', () => {
    const store = fresh();
    const summary = result({ accuracy: 1, total: 260, maxCombo: 260, perfect: 260 });
    store.record('winter', 'hard', summary);
    const got = recordPerformance(store, { entry: entry('winter'), level: 'hard', summary, date: NOON });
    expect(ids(got.unlocked)).toEqual(expect.arrayContaining(['env:prism', 'env:event-horizon', 'keys:neon', 'keys:holographic']));
    expect(got.achievements).toEqual(expect.arrayContaining(['first-light', 'in-the-flow', 'precisionist', 'flawless', 'unbroken', 'hard-won']));
    const again = recordPerformance(store, { entry: entry('winter'), level: 'hard', summary, date: NOON });
    expect([again.unlocked, again.achievements]).toEqual([[], []]);
  });
});

describe('achievements', () => {
  it('are two dozen or so, named plainly and each different', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const { name, line } of ACHIEVEMENTS) {
      expect(name).toBe(name.toLowerCase());
      expect(line.endsWith('.')).toBe(true);
      expect(line).not.toContain('—');
    }
    for (const id of ['in-the-flow', 'precisionist', 'flawless', 'unbroken', 'virtuoso']) expect(ACHIEVEMENTS.some((a) => a.id === id)).toBe(true);
  });

  it('can all be earned', () => {
    const store = fresh();
    settle(store);
    const perfect = { accuracy: 1, total: 600, maxCombo: 600, perfect: 600, meanOffset: 0.001 };
    const insight = { bias: 0, spread: 0.012 };
    const easiest = library.filter((s) => !s.recording);
    easiest.slice(0, 30).forEach((song, i) => play(store, song.id, 'hard', perfect, { insight, date: day(i % 8), seconds: 200, songs: library }));
    play(store, easiest[0].id, 'easy', perfect);
    play(store, easiest[0].id, 'normal', perfect);
    play(store, easiest[1].id, 'easy', { accuracy: 0.8, miss: 3 });
    play(store, easiest[1].id, 'easy', { accuracy: 0.9, miss: 1 }, { mode: 'ghost' });
    play(store, 'winter', 'hard', perfect, { mode: 'precision' });
    play(store, 'winter', 'hard', perfect, { mode: 'pulse' });
    play(store, 'winter', 'hard', { ...perfect, fell: false }, { mode: 'survival' });
    store.runs = { marathon: { 'first-light': { easy: { score: 1 } } }, endless: { easy: { pieces: 6 } } };
    for (let i = 0; i < 7 && !store.progress.dailies; i += 1) {
      const c = daily(day(i), library);
      play(store, c.song, c.level, perfect, { date: day(i), songs: library, mode: c.mode });
    }
    const w = weekly(NOON, library);
    play(store, w.song, w.level, perfect, { songs: library, mode: w.mode });
    play(store, 'winter', 'easy', perfect);
    expect(ACHIEVEMENTS.filter((a) => !store.progress.achievements[a.id]).map((a) => a.id)).toEqual([]);
  });

  it('never come from practice, zen, flow, autoplay, watching or imported pieces', () => {
    const store = fresh();
    const perfect = { accuracy: 1, total: 600, maxCombo: 600, perfect: 600 };
    const mine = { id: 'my-one', shelf: 'yours', stars: { easy: 9 }, charts: { easy: { notes: [{ time: 1, lane: 0, duration: 0 }] } } };
    for (const mode of ['practice', 'zen', 'flow']) play(store, 'winter', 'hard', perfect, { mode });
    play(store, 'winter', 'hard', perfect, { auto: true });
    recordPerformance(store, { entry: mine, level: 'easy', summary: result(perfect), seconds: 50, date: NOON, songs: [mine] });
    store.record(scoreKey(mine, 'easy'), 'easy', result(perfect));
    expect(play(store, 'winter', 'hard', perfect, { replay: true })).toEqual({ unlocked: [], achievements: [], mastery: null, challenges: [] });
    expect(store.progress.achievements).toEqual({});
    expect(store.progress.unlocked).toEqual({});
    expect(isUnlocked(store, 'env', 'event-horizon')).toBe(false);
    expect(stats(store, NOON)).toMatchObject({ plays: 5, seconds: 450, songs: 0, fullCombos: 0, maxCombo: 0 });
    // An imported piece is still mastered, though it earns nothing else.
    expect(mastery(store, mine)).toBe(2);
  });

  it('give a fallen survival run no credit for finishing', () => {
    const store = fresh();
    const got = play(store, 'winter', 'hard', { accuracy: 0.99, miss: 1, maxCombo: 120, fell: true }, { mode: 'survival' });
    expect(got.achievements).toEqual([]);
    expect(ids(got.unlocked)).toContain('env:prism');
    expect(mastery(store, entry('winter'))).toBe(0);
    expect(history(store, entry('winter'), 'hard')[0]).toMatchObject({ fell: true, category: 'survival' });
  });
});

describe('mastery and history', () => {
  it('climbs through five named steps', () => {
    const store = fresh();
    const winter = entry('winter');
    expect(MASTERY).toHaveLength(6);
    const steps = [['easy', 0.6], ['easy', 0.8], ['normal', 0.9], ['normal', 0.96], ['hard', 0.97]].map(([level, accuracy]) => play(store, 'winter', level, { accuracy, miss: 2 }).mastery);
    expect(steps).toEqual([{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 4 }, { from: 4, to: 5 }]);
    expect(mastery(store, winter)).toBe(5);
    expect(completion(store, winter)).toEqual({ easy: true, normal: true, hard: true });
    expect(completion(store, entry('moonlight'))).toEqual({ easy: false, normal: false, hard: false });
  });

  it('keeps the last ten attempts, with their timing', () => {
    const store = fresh();
    for (let i = 0; i < 14; i += 1) play(store, 'winter', 'easy', { accuracy: 0.8 }, { date: day(i), insight: { bias: 0.01, spread: 0.03 } });
    const kept = history(store, entry('winter'), 'easy');
    expect(kept).toHaveLength(10);
    expect(kept[0].at).toBe(day(4));
    expect(kept.at(-1)).toMatchObject({ bias: 0.01, spread: 0.03, mode: 'standard' });
  });

  it('measures improvement against the best ever, not only recent attempts', () => {
    const store = fresh();
    play(store, 'winter', 'easy', { accuracy: 0.97 });
    for (let i = 0; i < 11; i += 1) play(store, 'winter', 'easy', { accuracy: 0.7, miss: 4 });
    expect(play(store, 'winter', 'easy', { accuracy: 0.9 }, { mode: 'ghost' }).achievements).not.toContain('ahead');
    expect(play(store, 'winter', 'easy', { accuracy: 0.99 }, { mode: 'ghost' }).achievements).toContain('ahead');
  });
});

describe('daily and weekly challenges', () => {
  it('follow from the date and the library alone', () => {
    const late = new Date(2026, 11, 26, 23, 59).getTime();
    expect(daily(late, library)).toEqual(daily(NOON, [...library].reverse()));
    expect(daily(NOON, library).id).toBe('daily-2026-12-26');
    expect(weekly(NOON, library).id).toBe('weekly-2026-W52');
    expect(weekly(new Date(2027, 0, 1, 12), library).id).toBe('weekly-2026-W53');
    expect(weekly(new Date(2027, 0, 4, 12), library).id).toBe('weekly-2027-W01');
    expect(weekly(day(-5), library)).toEqual(weekly(day(1), library));
    expect(daily(NOON, [])).toBeNull();
  });

  it('vary, stay possible and never ask for a recording', () => {
    const kinds = new Set();
    for (let i = 0; i < 400; i += 1) {
      for (const c of [daily(day(i), library), weekly(day(i * 7), library)]) {
        const song = entry(c.song);
        expect(song.recording).toBeFalsy();
        expect(c.text).toBeTruthy();
        expect(c.text).not.toContain('—');
        kinds.add(`${c.goal.kind} ${c.mode}`);
        if (c.goal.kind === 'combo') expect(c.goal.value).toBeLessThan(song.counts[c.level]);
      }
    }
    expect([...kinds].sort()).toEqual(['accuracy precision', 'accuracy standard', 'combo standard', 'full standard', 'misses standard', 'perfects standard', 'rank standard', 'survive survival']);
  });

  it('is met once, by the right piece, level and mode', () => {
    const store = fresh();
    const c = daily(NOON, library);
    const perfect = { accuracy: 1, total: 400, maxCombo: 400, perfect: 400, ...(c.mode === 'survival' ? { fell: false } : {}) };
    const other = c.level === 'easy' ? 'hard' : 'easy';
    expect(play(store, c.song, other, perfect, { songs: library, mode: c.mode }).challenges.filter((x) => x.kind === 'daily')).toEqual([]);
    const got = play(store, c.song, c.level, perfect, { songs: library, mode: c.mode });
    expect(got.challenges.map((x) => x.id)).toContain(c.id);
    expect(challengeDone(store, c)).toBe(true);
    expect(play(store, c.song, c.level, perfect, { songs: library, mode: c.mode }).challenges).toEqual([]);
    expect(stats(store, NOON).dailies).toBe(1);
  });
});

describe('days and totals', () => {
  it('counts a streak without punishing its end', () => {
    const store = fresh();
    for (const n of [0, 1, 2, 2, 5, 6]) play(store, 'winter', 'easy', {}, { date: day(n) });
    expect(stats(store, day(6))).toMatchObject({ days: 5, streak: { current: 2, longest: 3 } });
    expect(stats(store, day(7)).streak.current).toBe(2);
    expect(stats(store, day(9))).toMatchObject({ days: 5, streak: { current: 0, longest: 3 } });
    play(store, 'winter', 'easy', {}, { date: day(-3) });
    expect(stats(store, day(6)).days).toBe(5);
  });

  it('adds up what was played and keeps it between visits', () => {
    const store = fresh();
    play(store, 'winter', 'easy', { total: 100, perfect: 60, miss: 0, accuracy: 0.96 });
    play(store, 'winter', 'hard', { total: 100, perfect: 20, miss: 10, accuracy: 0.8 });
    const back = new Store(store.storage);
    expect(stats(back, NOON)).toMatchObject({
      plays: 2, seconds: 200, songs: 1, charts: 2, completion: { easy: 1, normal: 0, hard: 1 }, fullCombos: 1, sRanks: 1, hits: 190, achievements: { total: ACHIEVEMENTS.length },
    });
    expect(stats(back, NOON).perfectShare).toBeCloseTo(80 / 190, 9);
  });
});
