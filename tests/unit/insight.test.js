import { describe, expect, it } from 'vitest';
import { analyse, compare } from '../../src/game/insight.js';
import { Judge } from '../../src/game/judge.js';
import { Score } from '../../src/game/score.js';

const notes = Array.from({ length: 240 }, (_, index) => ({ index, time: 1 + index * 0.4, lane: index % 4, duration: index % 16 === 5 ? 0.3 : 0 }));
const song = { duration: 100, phrases: Array.from({ length: 30 }, (_, i) => i * 3.3) };

// `hand(note)` says how late each note is played, or null to leave it.
function performance(hand, extra = []) {
  const judge = new Judge(notes);
  const score = new Score(notes.length);
  const events = [];
  const acts = [...extra];
  for (const note of notes) {
    const lean = hand(note);
    if (lean === null) continue;
    acts.push([note.time + lean, 0, note.lane], [note.time + lean + Math.max(note.duration, 0.05), 1, note.lane]);
  }
  acts.sort((a, b) => a[0] - b[0]);
  const take = (found, at) => {
    for (const event of found) {
      score.apply(event);
      events.push({ ...event, at });
    }
  };
  for (const [time, up, lane] of acts) take(up ? judge.release(lane, time) : judge.press(lane, time), time);
  take(judge.advance(999), 999);
  return { events, summary: score.summary() };
}

const read = (hand, extra) => analyse(performance(hand, extra).events, notes, song);
const wobble = (i, size) => ((i % 5) - 2) * size;

describe('insight', () => {
  it('agrees with the score about what happened', () => {
    const { events, summary } = performance((n) => (n.index % 9 === 0 ? null : wobble(n.index, 0.03)));
    const seen = analyse(events, notes, song);
    expect(seen.accuracy).toBeCloseTo(summary.accuracy, 10);
    expect(seen).toMatchObject({ notes: 240, misses: summary.counts.miss, maxCombo: summary.maxCombo, slips: summary.slips });
    expect(seen.bias).toBeCloseTo(summary.meanOffset, 10);
    expect(seen.lanes.reduce((n, lane) => n + lane.notes, 0)).toBe(240);
    expect(seen.histogram.bins.reduce((a, b) => a + b, 0)).toBe(seen.hits);
    expect(seen.histogram.from).toBeCloseTo(-0.15, 9);
    expect(seen.early + seen.late).toBeLessThanOrEqual(seen.hits);
  });

  it('cuts the song into at most twelve parts from its phrases', () => {
    const seen = read(() => 0);
    expect(seen.sections).toHaveLength(12);
    expect(seen.sections[0].from).toBe(0);
    expect(seen.sections.at(-1).to).toBe(100);
    for (let i = 1; i < 12; i += 1) expect(seen.sections[i].from).toBe(seen.sections[i - 1].to);
    expect(seen.sections.reduce((n, s) => n + s.notes, 0)).toBe(240);
    expect(analyse(performance(() => 0).events, notes, { duration: 100, phrases: [0, 50] }).sections).toHaveLength(2);
    expect(analyse(performance(() => 0).events, notes, { duration: 100 }).sections).toHaveLength(8);
  });

  it('draws accuracy and combo over time', () => {
    const seen = read((n) => (n.index === 120 ? null : 0));
    expect(seen.curve).toHaveLength(40);
    expect(Math.min(...seen.curve.map((p) => p.accuracy))).toBeLessThan(1);
    const broke = seen.combo.findIndex((p, i) => i > 0 && p.combo === 0 && seen.combo[i - 1].combo === 120);
    expect(broke).toBeGreaterThan(0);
    expect(seen.combo.at(-1).combo).toBe(119);
    for (let i = 1; i < seen.combo.length; i += 1) expect(seen.combo[i].time).toBeGreaterThanOrEqual(seen.combo[i - 1].time);
  });

  it('names a lean in one hand', () => {
    const seen = read((n) => wobble(n.index, 0.004) - (n.lane < 2 ? 0.024 : 0));
    expect(seen.advice[0]).toMatchObject({ kind: 'timing', ms: -24, text: 'you play about 24 ms early in the left hand' });
    expect(seen.hands.left.bias).toBeLessThan(-0.02);
  });

  it('names a lean in both', () => {
    expect(read((n) => 0.03 + wobble(n.index, 0.004)).advice[0].text).toBe('you play about 30 ms late');
  });

  it('points at the part, the stretch and the key that slip', () => {
    const rough = read((n) => (n.time > 75 && n.index % 3 === 0 ? null : 0));
    expect(rough.advice.map((a) => a.kind)).toEqual(['section', 'stamina']);
    expect(rough.sections[rough.hardest].from).toBeGreaterThan(70);
    expect(rough.advice[0].section).toBe(rough.hardest);
    expect(rough.stamina.first).toBeGreaterThan(rough.stamina.last);
    const lane = read((n) => (n.lane === 3 && n.index % 8 === 3 ? null : 0));
    expect(lane.advice.map((a) => a.kind)).toContain('lane');
    expect(lane.advice.find((a) => a.kind === 'lane').text).toMatch(/^the far right key is your weakest, at \d+%$/);
  });

  it('counts slips and wandering timing, and praises only what earns it', () => {
    const extra = Array.from({ length: 12 }, (_, i) => [notes[i * 10].time - 0.02, 0, (notes[i * 10].lane + 1) % 4]);
    expect(read(() => 0, extra).advice.map((a) => a.kind)).toContain('slips');
    expect(read((n) => wobble(n.index, 0.045)).advice.map((a) => a.kind)).toContain('spread');
    expect(read((n) => wobble(n.index, 0.008)).advice).toEqual([expect.objectContaining({ kind: 'steady' })]);
  });

  it('says nothing it cannot support, and never more than three things', () => {
    expect(analyse([], notes, song)).toMatchObject({ notes: 0, hits: 0, accuracy: null, advice: [], sections: [], curve: [], combo: [], hardest: null, stamina: null });
    const short = performance((n) => (n.index < 10 ? 0.06 : null)).events.filter((e) => e.index < 10);
    expect(analyse(short, notes, song).advice).toEqual([]);
    const worst = read((n) => (n.time > 70 && n.index % 2 ? null : 0.06 + wobble(n.index, 0.02)));
    expect(worst.advice.length).toBeLessThanOrEqual(3);
    for (const { text } of worst.advice) expect(text).toBe(text.toLowerCase());
  });

  it('compares two performances', () => {
    const before = read((n) => (n.time > 50 && n.index % 4 === 0 ? null : 0.02));
    const after = read(() => 0);
    const moved = compare(after, before);
    expect(moved.accuracy).toBeGreaterThan(0);
    expect(moved.misses).toBeLessThan(0);
    expect(moved.sections).toHaveLength(12);
    expect(moved.better).toBeGreaterThanOrEqual(6);
    expect(moved.worse).toBeNull();
    expect(compare(after, analyse([], notes, song))).toMatchObject({ accuracy: null, sections: [] });
  });
});
