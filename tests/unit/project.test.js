import { describe, expect, it } from 'vitest';
import { Judge } from '../../src/game/judge.js';
import { fingerprint, scoreKey } from '../../src/game/replay.js';
import { Score } from '../../src/game/score.js';
import { LEVELS, unpackSong } from '../../src/game/song.js';
import { MOTIFS, createProject, tapTempo } from '../../src/workshop/project.js';

function heard(hash = 0xabc) {
  const seconds = 40;
  const beats = Array.from({ length: seconds * 2 }, (_, i) => i * 0.5);
  const onsets = Array.from({ length: (seconds - 1) * 4 }, (_, i) => ({
    time: 0.5 + i * 0.25, strength: i % 2 ? 0.6 : 1, low: i % 2 ? 0.1 : 0.9, mid: 0.4, high: 0.3, pitch: 60 + (i % 9), sustain: 0.2,
  }));
  return {
    hash, duration: seconds, bpm: 120, confidence: 0.9, beats, downbeat: 0, phrases: beats.filter((_, i) => i % 16 === 0),
    onsets, level: { rate: 50, values: new Float32Array(seconds * 50).fill(0.6) },
  };
}

const blank = () => createProject({ analysis: heard(), charts: { easy: { notes: [] }, normal: { notes: [] }, hard: { notes: [] } } });
const times = (project) => project.notes().map((n) => n.time);

describe('editing', () => {
  it('adds, moves, resizes and removes notes in time order', () => {
    const project = blank();
    const later = project.add({ time: 3, lane: 1 });
    const first = project.add({ time: 1, lane: 2 });
    expect(times(project)).toEqual([1, 3]);
    expect(project.add({ time: 1.005, lane: 2 })).toBe(first);
    project.move([first, later], { time: 0.5, lane: 1 });
    expect(project.notes().map((n) => [n.time, n.lane])).toEqual([[1.5, 3], [3.5, 2]]);
    project.resize(first, 1.25);
    expect(project.note(first).duration).toBe(1.25);
    project.resize(first, 0.04);
    expect(project.note(first).duration).toBe(0);
    project.setLane(later, 9);
    expect(project.note(later).lane).toBe(3);
    expect(project.remove(first)).toBe(1);
    expect(project.remove(first)).toBe(0);
    expect(times(project)).toEqual([3.5]);
  });

  it('keeps a moved selection inside the piece and on the four keys', () => {
    const project = blank();
    const a = project.add({ time: 1, lane: 0 });
    const b = project.add({ time: 39, lane: 3 });
    expect(project.move([a, b], { time: -5 })).toBe(true);
    expect(times(project)).toEqual([0, 38]);
    expect(project.move([a, b], { time: 100, lane: 2 })).toBe(true);
    expect(times(project)[1]).toBeCloseTo(39.99, 3);
    expect(project.notes().map((n) => n.lane)).toEqual([0, 3]);
  });

  it('treats two notes at one moment as a chord', () => {
    const project = blank();
    const id = project.add({ time: 2, lane: 1 });
    const partner = project.chord(id);
    expect(project.notes()).toHaveLength(2);
    expect(project.note(id).chord).toBeGreaterThan(0);
    expect(project.note(partner).chord).toBe(project.note(id).chord);
    expect(project.chord(id)).toBe(partner);
    project.move(partner, { time: 1 });
    expect(project.notes().map((n) => n.chord)).toEqual([0, 0]);
    project.move(partner, { time: -1 });
    expect(project.note(id).chord).toBeGreaterThan(0);
    project.chord(id, false);
    expect(project.notes()).toHaveLength(1);
    expect(project.note(id).chord).toBe(0);
  });

  it('ties glides and drops one that loses its company', () => {
    const project = blank();
    const ids = [0, 1, 2].map((i) => project.add({ time: 1 + i * 0.25, lane: i }));
    expect(project.glide(ids[0])).toBe(false);
    project.glide(ids);
    expect(new Set(project.notes().map((n) => n.glide)).size).toBe(1);
    project.remove(ids.slice(1));
    expect(project.note(ids[0]).glide).toBe(0);
  });

  it('snaps to divisions of the beat', () => {
    const project = blank();
    expect(project.snap(1.13, 1)).toBe(1);
    expect(project.snap(1.13, 4)).toBe(1.125);
    expect(project.snap(1.13, 3)).toBeCloseTo(1.1667, 4);
    expect(project.snap(1.13, 0)).toBe(1.13);
    expect(project.snap(39.9, 2)).toBe(39.99);
    const id = project.add({ time: 1.13, lane: 0 });
    expect(project.quantise([id], 4)).toBe(1);
    expect(times(project)).toEqual([1.125]);
    expect(project.quantise([id], 4)).toBe(0);
  });

  it('copies and pastes, glides and all', () => {
    const project = blank();
    const ids = [0, 1].map((i) => project.add({ time: 1 + i * 0.25, lane: i }));
    project.glide(ids);
    const copied = project.copy(ids);
    const pasted = project.paste(copied, 10);
    expect(times(project)).toEqual([1, 1.25, 10, 10.25]);
    const [a, b] = pasted.map((id) => project.note(id));
    expect(a.glide).toBe(b.glide);
    expect(a.glide).not.toBe(project.note(ids[0]).glide);
    project.undo();
    expect(times(project)).toEqual([1, 1.25]);
  });

  it('undoes and redoes, a whole drag at once', () => {
    const project = blank();
    expect(project.dirty).toBe(true);
    project.saved();
    expect([project.dirty, project.canUndo]).toEqual([false, false]);
    const id = project.add({ time: 1, lane: 0 });
    project.begin();
    for (let i = 0; i < 20; i += 1) project.move(id, { time: 0.1 });
    project.end();
    expect(project.dirty).toBe(true);
    project.undo();
    expect(times(project)).toEqual([1]);
    project.undo();
    expect(times(project)).toEqual([]);
    expect([project.dirty, project.undo(), project.canRedo]).toEqual([false, false, true]);
    project.redo();
    project.redo();
    expect(times(project)[0]).toBeCloseTo(3, 6);
    project.begin();
    project.move(id, { time: 1 });
    project.cancel();
    expect(times(project)[0]).toBeCloseTo(3, 6);
  });

  it('tells its listeners, and only about real changes', () => {
    const project = blank();
    let count = 0;
    const stop = project.subscribe(() => { count += 1; });
    const id = project.add({ time: 1, lane: 0 });
    project.resize(id, 0);
    project.setLane(id, 0);
    project.setMeta({ title: '' });
    expect(count).toBe(1);
    project.setLevel('hard');
    stop();
    project.add({ time: 2, lane: 0 });
    expect(count).toBe(2);
    expect(project.notes('normal')).toHaveLength(1);
    expect(project.notes()).toHaveLength(1);
  });

  it('lists problems and mends them as one step', () => {
    const project = blank();
    project.add({ time: 1, lane: 0, duration: 2 });
    const second = project.add({ time: 2, lane: 0 });
    expect(project.check()).toMatchObject([{ kind: 'inside-hold', id: second }]);
    expect(project.repair()).toBe(1);
    expect(project.check()).toEqual([]);
    project.undo();
    expect(project.check()).toHaveLength(1);
  });

  it('takes a new name, colours and tempo', () => {
    const project = blank();
    project.setMeta({ title: '  a\u0000 name ', composer: 'someone', palette: ['#000000', 'red'], motif: 'nothing' });
    expect(project.meta.title).toBe('a  name');
    expect(project.meta.palette[0]).not.toBe('#000000');
    expect(MOTIFS).toContain(project.meta.motif);
    expect(project.setTempo(10)).toBe(false);
    project.setTempo(100, 3.25);
    expect(project.bpm).toBe(100);
    expect(project.beats[project.downbeat]).toBeCloseTo(3.25 % 0.6 + Math.floor(project.downbeat) * 0.6, 6);
    expect(project.beats.some((t) => Math.abs(t - 3.25) < 1e-6)).toBe(true);
    expect((project.beats.findIndex((t) => Math.abs(t - 3.25) < 1e-6) - project.downbeat) % 4).toBe(0);
    project.undo();
    expect(project.bpm).toBe(120);
  });

  it('writes charts again on request', () => {
    const project = createProject({ analysis: heard() });
    const before = project.notes('hard');
    project.remove(before.map((n) => n.id), 'hard');
    project.regenerate('hard');
    expect(project.notes('hard').map((n) => [n.time, n.lane])).toEqual(before.map((n) => [n.time, n.lane]));
  });

  it('reads a tempo from taps', () => {
    const taps = [2, 2.51, 2.99, 3.5, 4.5, 5.01, 5.5];
    const { bpm, first } = tapTempo(taps);
    expect(bpm).toBeGreaterThan(118);
    expect(bpm).toBeLessThan(122);
    expect(first).toBeCloseTo(2, 1);
    expect(tapTempo([1, 2, 3])).toBe(null);
    expect(tapTempo([1, 1, 1, 1])).toBe(null);
  });
});

describe('the piece the game plays', () => {
  const project = createProject({ analysis: heard(), meta: { title: 'night drive', composer: 'me' } });
  const { chart, entry } = project.toSong();
  const song = unpackSong(JSON.parse(JSON.stringify(chart)));

  it('has the shape of a packed song and a library entry', () => {
    expect(chart).toMatchObject({ version: 2, id: 'my-00000abc', title: 'night drive', composer: 'me', short: 'me', work: '', shelf: 'yours', recording: true, bpm: 120, countPulse: 0.5, duration: 40, length: 40, samples: [], ending: [] });
    expect(chart.melody[0]).toEqual([0.5, 0.2, 60, 105, 0, 0]);
    expect(chart.beats.slice(0, 5)).toEqual([[0, 1], [0.5, 0], [1, 0], [1.5, 0], [2, 1]]);
    expect(chart.pulses.length).toBeGreaterThan(10);
    expect(entry).toMatchObject({ id: chart.id, shelf: 'yours', recording: true, bpm: 120 });
    expect(entry.contour.length).toBeGreaterThan(20);
    for (const level of LEVELS) {
      expect(entry.counts[level]).toBe(song.charts[level].notes.length);
      expect(entry.stars[level]).toBe(song.charts[level].stars);
    }
  });

  it.each(LEVELS)('gives every sound to one press and can be played flawlessly on %s', (level) => {
    const { notes } = song.charts[level];
    expect(notes.flatMap((n) => n.tones).sort((a, b) => a - b)).toEqual(song.melody.map((_, i) => i));
    for (const n of notes) if (n.chord) expect(notes[n.partner].time).toBe(n.time);
    const judge = new Judge(notes);
    const score = new Score(notes.length);
    const acts = notes.flatMap((n) => [[n.time, 0, n.lane], ...(n.duration ? [[n.time + n.duration - 0.05, 1, n.lane]] : [])]);
    acts.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    for (const [time, up, lane] of acts) (up ? judge.release(lane, time) : judge.press(lane, time)).forEach((e) => score.apply(e));
    expect(score.summary()).toMatchObject({ score: 1000000, fullCombo: true });
  });

  it('keys scores by the chart, so an edited one starts afresh', () => {
    for (const level of LEVELS) {
      expect(entry.fingerprints[level]).toBe(fingerprint(song.charts[level].notes));
      expect(scoreKey(entry, level)).toBe(`my-00000abc~${fingerprint(song.charts[level].notes).toString(16)}`);
    }
    const other = createProject({ analysis: heard(), meta: { title: 'night drive' } });
    other.setLane(other.notes('easy')[0].id, (other.notes('easy')[0].lane + 1) % 4, 'easy');
    expect(scoreKey(other.toSong().entry, 'easy')).not.toBe(scoreKey(entry, 'easy'));
    expect(scoreKey(other.toSong().entry, 'hard')).toBe(scoreKey(entry, 'hard'));
  });

  it('opens again as it was left', () => {
    const again = createProject({ analysis: heard(), saved: chart });
    expect(again.dirty).toBe(false);
    expect(again.toSong()).toEqual({ chart, entry });
  });

  it('stays valid with no sound at all', () => {
    const empty = createProject({ analysis: { ...heard(), onsets: [] } }).toSong();
    expect(unpackSong(empty.chart).charts.hard.notes).toEqual([]);
    expect(empty.entry.contour).toHaveLength(2);
  });
});

describe('chart files', () => {
  const source = createProject({ analysis: heard(), meta: { title: 'shared' } });
  const file = source.export();

  it('carry the chart and never the audio', () => {
    const data = JSON.parse(file);
    expect(data.about).toContain('no audio');
    expect(data.audio).toEqual({ hash: '00000abc', duration: 40 });
    expect(Object.keys(data).sort()).toEqual(['about', 'audio', 'beats', 'bpm', 'charts', 'downbeat', 'format', 'meta', 'phrases', 'version']);
  });

  it('bring the same chart back, as one step', () => {
    const project = blank();
    expect(project.import(file)).toEqual({ ok: true, mismatch: false, dropped: 0, reason: '' });
    expect(project.meta.title).toBe('shared');
    for (const level of LEVELS) expect(project.toSong().entry.fingerprints[level]).toBe(source.toSong().entry.fingerprints[level]);
    project.undo();
    expect(project.notes()).toEqual([]);
  });

  it('notice other audio', () => {
    const project = createProject({ analysis: { ...heard(0xdef), duration: 20 } });
    const before = project.notes();
    expect(project.import(file)).toMatchObject({ ok: false, mismatch: true });
    expect(project.notes()).toBe(before);
    const forced = project.import(file, { force: true });
    expect(forced).toMatchObject({ ok: true, mismatch: true });
    expect(forced.dropped).toBeGreaterThan(0);
    expect(Math.max(...times(project))).toBeLessThan(20);
  });

  const bent = (change) => {
    const data = JSON.parse(file);
    change(data);
    return JSON.stringify(data);
  };

  it.each([
    ['nothing', ''],
    ['not text', 42],
    ['not json', '{oops'],
    ['another kind of file', '{"format":"something"}'],
    ['null', 'null'],
    ['a later version', bent((d) => { d.version = 2; })],
    ['an impossible key', bent((d) => { d.charts.easy[0][1] = 7; })],
    ['a time that is text', bent((d) => { d.charts.hard[0][0] = '1'; })],
    ['a negative time', bent((d) => { d.charts.hard[0][0] = -1; })],
    ['a short row', bent((d) => { d.charts.normal[0].pop(); })],
    ['a missing level', bent((d) => { delete d.charts.easy; })],
    ['too many notes', bent((d) => { d.charts.easy = Array.from({ length: 6001 }, () => [1, 0, 0, 0, 0]); })],
    ['beats out of order', bent((d) => { d.beats = [2, 1]; })],
    ['a wild tempo', bent((d) => { d.bpm = 1e9; })],
    ['no audio named', bent((d) => { delete d.audio; })],
    ['enormous text', `"${'x'.repeat(4e6)}"`],
    ['deep nesting', `${'['.repeat(1e5)}${']'.repeat(1e5)}`],
  ])('refuse %s without changing anything', (_, text) => {
    const project = blank();
    const result = project.import(text, { force: true });
    expect(result.ok).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(project.canUndo).toBe(false);
  });

  it('take only words for a name', () => {
    const project = blank();
    const { title } = project.meta;
    expect(project.import(JSON.stringify({ ...JSON.parse(file), meta: { title: { toString: 1 }, composer: 4 } })).ok).toBe(true);
    expect(project.meta.title).toBe(title);
  });

  it('ignore what they were not asked to carry', () => {
    const project = blank();
    const sly = file.replace('"meta":{', '"__proto__":{"polluted":1},"meta":{"__proto__":{"polluted":1},"extra":"<img>",');
    expect(project.import(sly).ok).toBe(true);
    expect({}.polluted).toBeUndefined();
    expect(Object.keys(project.meta).sort()).toEqual(['composer', 'motif', 'palette', 'title']);
  });
});
