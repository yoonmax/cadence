import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/game/song.js';
import { ARRANGE, generate, rate } from '../../src/workshop/chart.js';
import { check } from '../../src/workshop/validate.js';

// Eighth notes at 120 to the minute, the beats stronger than what falls between them.
function heard({ seconds = 60, hash = 1, sustain = () => 0.2, every = 0.25, confidence = 0.9 } = {}) {
  const beats = Array.from({ length: seconds * 2 }, (_, i) => i * 0.5);
  const onsets = [];
  for (let i = 1; i * every < seconds - 0.5; i += 1) {
    const time = i * every;
    const onBeat = Math.abs(time * 2 - Math.round(time * 2)) < 1e-6;
    onsets.push({
      time: time + (i % 3) * 0.004,
      strength: onBeat ? 0.9 + (i % 5) * 0.05 : 0.45 + (i % 7) * 0.08,
      low: onBeat ? 0.8 : 0.1,
      mid: 0.5,
      high: 0.4,
      pitch: 60 + [0, 4, 7, 12, 7, 4, 2, 5][i % 8],
      sustain: sustain(i),
    });
  }
  return { hash, duration: seconds, bpm: 120, confidence, beats, downbeat: 0, phrases: beats.filter((_, i) => i % 16 === 0), onsets };
}

describe('writing charts', () => {
  const analysis = heard();
  const charts = generate(analysis);

  it('writes the same charts for the same audio and others for other audio', () => {
    expect(generate(heard())).toEqual(charts);
    expect(generate(heard({ hash: 99 })).hard.notes).not.toEqual(charts.hard.notes);
  });

  it('asks for more at each difficulty, at about the density of the built-in pieces', () => {
    const [easy, normal, hard] = LEVELS.map((level) => charts[level].notes.length);
    expect(normal).toBeGreaterThan(easy * 1.5);
    expect(hard).toBeGreaterThan(normal * 1.1);
    for (const level of LEVELS) {
      const perSecond = charts[level].notes.length / analysis.duration;
      expect(perSecond).toBeGreaterThan(ARRANGE[level].rate * 0.7);
      expect(perSecond).toBeLessThan(ARRANGE[level].rate * 1.3);
    }
    expect(charts.hard.stars).toBeGreaterThanOrEqual(charts.normal.stars);
    expect(charts.normal.stars).toBeGreaterThan(charts.easy.stars);
  });

  it.each(LEVELS)('keeps %s playable', (level) => {
    const { notes } = charts[level];
    expect(check({ notes }, { duration: analysis.duration })).toEqual([]);
    const at = [...new Set(notes.map((n) => n.time))];
    at.slice(1).forEach((time, i) => expect(time - at[i]).toBeGreaterThanOrEqual(ARRANGE[level].gap * 0.96));
    let run = 1;
    notes.slice(1).forEach((n, i) => {
      const apart = n.time - notes[i].time;
      if (apart > 0 && apart < 0.2) expect(n.lane).not.toBe(notes[i].lane);
      run = n.lane === notes[i].lane && apart < 0.6 ? run + 1 : 1;
      expect(run).toBeLessThan(6);
    });
    // Every press sits on the grid the music was played to.
    for (const n of notes) expect(Math.abs(n.time * 8 - Math.round(n.time * 8))).toBeLessThan(0.002);
    expect(new Set(notes.map((n) => n.lane)).size).toBe(4);
  });

  it('gives chords and glides only to hard, and leaves room around them', () => {
    expect(charts.easy.notes.some((n) => n.chord || n.glide)).toBe(false);
    expect(charts.normal.notes.some((n) => n.chord || n.glide)).toBe(false);
    const { notes } = charts.hard;
    const chords = [...new Set(notes.filter((n) => n.chord).map((n) => n.time))];
    expect(chords.length).toBeGreaterThan(3);
    expect(chords.length).toBeLessThan(notes.length * 0.1);
    chords.slice(1).forEach((time, i) => expect(time - chords[i]).toBeGreaterThan(0.9));
    for (const time of chords) {
      expect(notes.filter((n) => n.time === time)).toHaveLength(2);
      for (const n of notes) if (n.time !== time) expect(Math.abs(n.time - time)).toBeGreaterThan(0.24);
    }
    const glides = new Set(notes.map((n) => n.glide).filter(Boolean));
    expect(glides.size).toBeLessThanOrEqual(Math.ceil(analysis.duration / 10));
    for (const tag of glides) expect(notes.filter((n) => n.glide === tag).length).toBeGreaterThanOrEqual(3);
  });

  it('holds notes that go on sounding, and ends them before the next press', () => {
    const long = generate(heard({ every: 2, sustain: () => 1.5 }));
    for (const level of LEVELS) {
      const { notes } = long[level];
      expect(notes.filter((n) => n.duration > 1).length).toBeGreaterThan(notes.length / 2);
      notes.slice(1).forEach((n, i) => {
        if (n.time !== notes[i].time) expect(notes[i].time + notes[i].duration).toBeLessThanOrEqual(n.time - 0.19);
      });
    }
    expect(charts.easy.notes.some((n) => n.duration)).toBe(false);
  });

  it('leaves notes where they were heard when there is no clear beat', () => {
    const loose = heard({ confidence: 0 });
    const times = new Set(loose.onsets.map((o) => Math.round(o.time * 1e4) / 1e4));
    for (const n of generate(loose).hard.notes) expect(times.has(n.time)).toBe(true);
  });

  it('writes empty charts for silence', () => {
    const none = generate({ ...heard(), onsets: [] });
    for (const level of LEVELS) expect(none[level]).toEqual({ stars: 1, notes: [] });
  });

  it('rates a chart by how often it asks for a press', () => {
    const every = (gap) => Array.from({ length: 100 }, (_, i) => ({ time: i * gap }));
    expect(rate(every(1))).toBeLessThan(rate(every(0.4)));
    expect(rate(every(0.05))).toBe(10);
    expect(rate([])).toBe(1);
  });
});
