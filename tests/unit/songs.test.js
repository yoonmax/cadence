import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS, unpackSong } from '../../src/game/song.js';
import { Judge } from '../../src/game/judge.js';
import { Score } from '../../src/game/score.js';
import { Store } from '../../src/store.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../../public/audio/${path}`, import.meta.url)));
const library = read('library.json').songs;

const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const spell = (midi) => names[midi % 12] + (Math.floor(midi / 12) - 1);

// Opening notes as printed in the editions credited in the README.
const OPENINGS = {
  'fur-elise': 'E5 Eb5 E5 Eb5 E5 B4 D5 C5 A4 C4 E4 A4 B4 E4 Ab4 B4 C5',
  'ode-to-joy': 'B4 B4 C5 D5 D5 C5 B4 A4 G4 G4 A4 B4 B4 A4 A4',
  'turkish-march': 'B4 A4 Ab4 A4 C5 D5 C5 B4 C5 E5 F5 E5 Eb5 E5 B5 A5 Ab5 A5 B5 A5 Ab5 A5 C6',
  moonlight: 'Ab3 C#4 E4 Ab3 C#4 E4 Ab3 C#4 E4 Ab3 C#4 E4',
  'mountain-king': 'F#3 F#4 B1 C#2 D2 E2 F#2 D2 F#2 F2 C#2 F2 E2 C2 E2 B1 C#2 D2',
  entertainer: 'D5 D6 E5 E6 C5 C6 A4 A5 B4 B5 G4 G5 D5 E5 C5 A4 B4 G4',
  nocturne: 'Bb4 G5 F5 G5 F5 Eb5 Bb4 G5 C5 C6 G5 Bb5 Ab5 G5 F5 G5 D5 Eb5',
  'i-got-rhythm': 'G4 Bb4 Eb4 Ab4 F#4 D4 F4 E4 G4 G4 Bb4 A4 C5 G4 C5 G4 Bb4 Eb4',
  'mack-the-knife': 'E4 G4 A4 A4 E4 G4 A4 A4 D4 F4 A4 A4 D4 F4 A4 G4 B4 D5',
  'stardust': 'A3 C4 B4 Ab4 C5 C#5 F4 A4 D5 G4 C5 E4 A4 C4 F4 F3 A3 D4',
  'aint-she-sweet': 'A4 A5 Ab4 Ab5 G4 G5 G5 F5 A5 G5 G5 A5 A5 Ab5 Bb5 C5 G5 B5',
  'carol-of-the-bells': 'Bb4 A4 Bb4 G4 Bb4 A4 Bb4 G4 Bb4 A4 Bb4 G4 Bb4 A4 Bb4 G4 Bb4 A4',
  'danny-boy': 'D4 C4 Eb4 F4 D4 G4 G4 C5 F4 Bb4 Eb4 G4 C4 F4 Eb4 Ab3 C4 D4',
  'bella-ciao': 'A4 B3 E4 F#4 G4 E4 B3 E4 F#4 G4 E4 B3 E4 F#4 G4 F#4 E4 G4',
  'la-cumparsita': 'D4 G4 Eb4 F4 C#4 Eb4 D4 F#4 C5 F#4 A4 D4 F#4 D4 Eb4 D4 C#4 D4',
  'daisy-bell': 'D5 D6 C#5 C#6 D5 D6 B4 B5 A4 A5 G4 G5 A4 A5 F#5 D5 D6 B5',
  'greensleeves': 'A4 C5 D5 E5 F5 E5 D5 B4 G4 A4 B4 C5 A4 A4 Ab4 A4 B4 Ab4',
  'korobeiniki': 'B4 F#4 G4 A4 G4 F#4 E4 E4 G4 B4 A4 G4 F#4 G4 A4 B4 G4 E4',
  'auld-lang-syne': 'C4 C4 F4 C4 F4 C4 F4 F4 A4 E4 G4 D4 F4 C4 G4 E4 A4 F4',
  'amazing-grace': 'D4 B3 D4 G4 B4 G4 D4 F4 G4 B4 A4 C4 D4 G4 E4 G4 E4 B3',
  'gymnopedie': 'G2 F#4 D2 F#4 G2 F#4 D2 F#4 F#5 A5 G5 F#5 C#5 B4 C#5 D5 A4 F#4',
  'swan-lake': 'F#5 F#5 D4 F#4 B4 C#5 D5 E5 F#5 D5 F#5 D5 F#5 B4 D5 B4 G4 D5',
  'liebestraum': 'Eb3 C4 Eb4 Ab4 C5 Ab4 Eb4 C4 Eb4 Ab4 C5 Ab4 Eb4 C4 E4 Bb4 C5 Bb4',
  'nocturne-c-sharp-minor': 'Ab4 C#5 Ab4 B4 F#4 A4 E4 Ab4 F#4 Eb4 Ab4 Ab4 C#5 Ab4 B4 F#4 A4 E4',
  'prelude-in-c': 'E4 G4 C5 E5 G4 C5 E5 E4 G4 C5 E5 G4 C5 E5 D4 A4 D5 F5',
  'blue-danube': 'D4 F#4 A4 A4 A4 F#5 A5 F#5 A5 A4 D5 F#5 D5 F#5 D4 D4 F#4 A4',
  'lacrimosa': 'C#5 D5 A5 Bb5 D5 C#5 C6 Bb5 A5 D6 Bb5 G5 E5 F5 A5 C#5 A4 C#5',
  'winter': 'F3 F3 F3 F3 F3 F3 F3 F3 G4 G4 G4 G4 G4 G4 G4 G4 C#5 C#5',
  'summer-storm': 'G4 G3 G3 G3 G3 G3 G3 G3 G3 G3 G3 G3 F4 G3 G3 G3 G3 G3',
  'moonlight-third': 'Ab2 C#3 E3 Ab3 C#3 E3 Ab3 C#4 E3 Ab3 C#4 E4 Ab3 C#4 E4 Ab4 C#4 E4',
  'maple-leaf-rag': 'Ab4 Eb4 Eb5 Ab4 C5 Eb4 Eb5 G4 Eb4 Eb5 G4 Bb4 Eb4 Eb5 Ab4 Eb4 Eb5 Ab4',
  'hungarian-rhapsody': 'C#4 C#4 C#4 Ab3 Ab3 C#4 B3 C#4 B3 F#3 F#3 B3 C#4 E4 D4 C#4 C#4 Ab3',
  'rachmaninoff-g-minor': 'G3 Bb3 D4 Bb3 D4 Bb3 D4 Bb3 D4 Bb3 Bb3 D4 G3 Bb3 D4 Bb3 D4 Bb3',
  'revolutionary-etude': 'G5 B5 Ab4 G4 F4 D4 Eb4 D4 B3 G3 Ab3 G3 F3 D3 Eb3 D3 B2 G2',
  'fantaisie-impromptu': 'Ab3 C#3 Ab3 C#4 E4 C#4 Ab3 C#3 Ab3 C#4 E4 C#4 Ab3 C#3 Ab3 C#4 E4 C#4',
  'la-campanella': 'Eb6 Eb7 Eb6 Eb7 Eb6 Eb7 Eb6 Eb7 Eb6 Eb7 Eb6 Eb7 Eb6 Eb7 Eb6 Eb7 Eb6 Eb7',
  'flight-of-the-bumblebee': 'E6 Eb6 D6 C#6 D6 C#6 C6 B5 C6 B5 Bb5 A5 Ab5 G5 F#5 F5 E5 Eb5',
  'beethoven-fifth': 'G3 G4 G3 G4 G3 G4 Eb4 F3 F4 F3 F4 F3 F4 D4 G4 G4 G4 Eb4',
  'ballade-no-1': 'D2 C4 D4 F#4 Bb4 A4 G4 G2 D5 Bb3 C5 A3 C4 D4 F#4 Bb4 A4 G4',
  'william-tell': 'B4 B4 B4 B4 B4 B4 B4 Ab4 E4 Ab4 B4 Ab4 B4 E5 B4 Ab4 E4 Ab4',
  'can-can': 'F#6 F6 E6 Ab5 D6 E5 Ab5 E5 A5 E6 F#6 F6 E6 Ab5 D6 D5 Ab5 C#5',
  'danse-macabre': 'D4 D4 D4 D4 D5 F#5 D3 A3 C3 F#3 A2 C3 Eb3 A4 Eb5 D4 A4 A4',
  'pathetique-third': 'G4 C5 D5 Eb5 G3 F5 D5 G3 Eb5 C5 G3 C4 D5 C5 B4 C5 D5 F5',
  'heroic-polonaise': 'C#5 F5 C5 Eb5 C5 Eb5 Ab3 Ab4 C5 Bb4 C#5 C#5 F5 C5 Eb5 F5 Eb5 B4',
  'black-keys-etude': 'F#6 Bb6 C#6 F#6 Eb6 F#6 C#6 F#6 Bb5 C#6 F#5 Bb5 F#5 Bb5 C#5 F#5 Eb5 F#5',
  'rachmaninoff-c-sharp-minor': 'A3 Ab3 C#3 Ab4 C#5 B4 E5 Bb4 Eb5 A3 A4 D5 Ab3 F#4 C5 C#3 Ab4 C#5',
  'toccata-in-d-minor': 'A4 A5 G4 G5 F4 F5 E4 E5 D4 D5 C#4 C#5 D4 D5 A4 E4 F4 C#4',
  'eine-kleine-nachtmusik': 'B4 G5 D5 G5 D5 G5 D5 G5 B5 D6 C6 A5 C6 A5 C6 A5 F#5 A5',
  'raindrop-prelude': 'F5 C#5 Ab4 Ab3 Ab3 Bb4 C5 Ab3 Ab3 Bb3 Ab3 C#5 F#4 Eb5 Ab4 F5 Bb4 F#5',
  'waltz-c-sharp-minor': 'Ab4 E5 E4 E4 G4 Eb5 C#4 C#4 Ab2 F#4 Ab4 B4 F#4 A4 F#4 Ab4 F#4 Eb5',
  'arabesque-no-1': 'C#4 C#5 E5 F#5 Ab5 Eb5 B4 B3 A3 A4 C#5 Eb5 E5 B4 Ab4 Ab3 C#4 C#5',
  'torrent-etude': 'Ab4 Ab5 F#5 E5 Eb5 C#5 C#6 Eb5 C5 C#5 Eb5 E5 C#5 Eb5 E5 F#5 Eb5 E5',
  'ocean-etude': 'Eb3 G3 Eb4 Eb4 G4 Eb5 Eb5 G5 Eb6 G5 Eb5 Eb5 G4 Eb4 Eb4 G3 D3 Ab3',
  'winter-wind-etude': 'E4 E4 E4 E4 F4 E4 C4 E4 C4 E4 C4 E4 C4 E4 C4 E4 C4 F4',
  'nocturne-c-minor': 'C3 G5 C3 Ab5 B2 G5 D5 Eb5 F5 Eb5 D5 Eb5 F5 G5 C5 C5 C5 D5',
  'pathetique-second': 'Ab3 C4 Eb3 Ab3 Eb3 G3 Bb3 Eb3 G3 Eb3 Ab3 Eb4 Eb3 Ab3 Eb3 Bb3 Eb3 Bb3',
  'waltz-a-minor': 'E4 A4 B4 C5 C5 D5 E5 F5 F4 B4 C5 D5 A5 G5 F5 E5 F5 E5',
  'minute-waltz': 'Ab4 Bb4 Ab4 G4 Ab4 C5 Bb4 G4 Ab4 Bb4 Ab4 C5 Bb4 G4 Ab4 C5 Bb4 G4',
  'gnossienne-no-1': 'A3 E5 G5 F#5 E5 E5 Eb5 E4 E5 Eb5 E4 A3 E5 G5 F#5 E5 G5 A5',
  'hungarian-dance-no-5': 'D4 D3 D2 G4 Bb4 D3 D2 G4 F#4 Eb3 C2 G4 A4 G4 D3 D2 D3 Eb4',
  'sugar-plum-fairy': 'E3 B3 E4 E3 C4 F#4 E3 C#4 G4 E3 C4 Eb4 E3 B3 E4 E3 C4 F#4',
  'tempest-third': 'A4 F5 E5 D5 A3 D4 A4 F5 E5 D5 A3 D4 A4 F5 E5 D5 A3 D4',
  'mazeppa': 'E6 Bb6 E5 B5 F6 B4 A4 Eb5 F#5 C6 C#5 G5 C#4 Ab4 D5 Ab3 Eb4 A4',
  'mozart-sonata-in-c': 'C5 G4 E4 G4 E5 G4 G5 G4 B4 G4 F4 C5 D5 C5 G4 E4 G4 A5',
  'invention-no-13': 'A2 E4 A4 C5 B4 E4 B4 D5 C5 E3 E5 C4 Ab4 E3 E5 D4 A4 E4',
  'minuet-in-g': 'D5 G4 A4 B4 C5 D5 G4 G4 E5 C5 B4 C5 D5 E5 F#5 G5 G4 G4',
  'prelude-e-minor': 'B3 B4 B4 E4 E4 E4 E4 E4 C5 E4 B4 E4 E4 E4 Eb4 Eb4 C5 Eb4',
  'nocturne-e-minor': 'E2 B2 G3 E3 C4 B3 E2 B2 G3 E3 C4 B3 B4 G5 B2 G3 E3 C4',
  'nocturne-d-flat': 'C#2 F4 Ab3 F4 C#4 F3 C#3 F4 Ab3 F4 C#4 F3 F5 F4 Ab3 F4 C#4 F3',
  'ballade-no-4': 'G4 G5 G4 G5 G4 G5 G4 G5 G4 G5 G4 G5 G4 G5 G4 G5 G4 G5',
  'funeral-march': 'F3 Bb3 F#3 Bb3 Bb3 F3 Bb3 C#3 F3 Bb3 F#3 Bb3 Bb3 F3 Bb3 C#3 F3 Bb3',
  'grande-valse-brillante': 'Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 Bb4 D5 Eb5',
  'waltz-e-minor': 'B2 Eb3 E3 G3 E4 B3 G3 F#3 G3 B3 G4 E4 B3 Bb3 B3 E4 B4 G4',
  'military-polonaise': 'C#4 A4 C#4 E4 C#4 E4 C#4 E4 D4 F#4 D4 Ab4 D4 A4 D4 B4 C#4 C#5',
  'canon-in-d': 'D3 A2 B2 F#2 G2 D2 G2 A2 F#5 E5 D5 C#5 B4 A4 B4 C#5',
};

describe.each(library.map((s) => [s.id]))('%s', (id) => {
  const song = unpackSong(read(`${id}/song.json`));

  it('carries complete metadata and a licensed source', () => {
    for (const field of ['title', 'composer', 'meter', 'bpm', 'duration', 'extent']) expect(song[field]).toBeTruthy();
    if (song.recording) {
      expect(song.source.license).toBe('Music provided by NoCopyrightSounds');
      expect(song.source.url).toMatch(/^https:\/\/ncs\.io\/\w+$/);
      expect([song.samples, song.ending]).toEqual([[], []]);
      return;
    }
    expect(song.key).toBeTruthy();
    expect(song.source.license).toMatch(/Public Domain|CC BY|CC0/);
    expect(song.source.url).toMatch(/^https:\/\/(www\.mutopiaproject\.org|musescore\.com\/user|github\.com\/pl-wnifc)\//);
  });

  it('opens with the notes of the published score', () => {
    if (!OPENINGS[id]) return;
    const expected = OPENINGS[id].split(' ');
    expect(song.melody.slice(0, expected.length).map((n) => spell(n.midi)).join(' ')).toBe(expected.join(' '));
  });

  it.each(LEVELS)('has a sound %s chart', (level) => {
    const { notes } = song.charts[level];
    const owners = notes.flatMap((n) => n.tones).sort((a, b) => a - b);
    expect(owners).toEqual(song.melody.map((_, i) => i));
    const free = [-1, -1, -1, -1];
    let previous = 0;
    for (const n of notes) {
      expect(n.time).toBeGreaterThanOrEqual(previous);
      expect(n.time - free[n.lane]).toBeGreaterThan(0.11);
      // Every press falls on a note somebody plays: the melody's, or on hard the other hand's.
      const heard = n.tones.length ? n.tones.map((t) => song.melody[t].time) : song.pulses.map(([at]) => at);
      const reach = n.tones.length || n.chord ? 0.03 : 0.09;
      expect(Math.min(...(n.chord ? [...heard, ...song.melody.map((m) => m.time)] : heard).map((at) => Math.abs(at - n.time)))).toBeLessThan(reach);
      if (level !== 'hard' && !n.chord) expect(n.tones.length).toBeGreaterThan(0);
      free[n.lane] = n.time + n.duration;
      previous = n.time;
    }
    expect(notes.at(-1).time).toBeLessThan(song.duration);
  });

  it.runIf(song.recording)('keeps to the beat of the recording, without long repeats on one key', () => {
    const step = 60 / song.bpm / 4;
    for (const level of LEVELS) {
      const { notes } = song.charts[level];
      for (const n of notes) {
        const off = Math.abs((n.time - song.beats[0][0]) / step - Math.round((n.time - song.beats[0][0]) / step)) * step;
        expect(off).toBeLessThan(0.002);
      }
      let run = 1;
      notes.slice(1).forEach((n, i) => {
        run = n.lane === notes[i].lane && n.time - notes[i].time < 0.6 ? run + 1 : 1;
        expect(run).toBeLessThan(9);
      });
    }
  });

  it('asks for more at each difficulty', () => {
    const [easy, normal, hard] = LEVELS.map((level) => song.charts[level]);
    expect(normal.notes.length).toBeGreaterThan(easy.notes.length * 1.5);
    expect(hard.notes.length).toBeGreaterThan(normal.notes.length * 1.1);
    expect(normal.stars).toBeGreaterThan(easy.stars);
    expect(hard.stars).toBeGreaterThanOrEqual(normal.stars);
  });

  it('leaves room around every chord on hard', () => {
    const { notes } = song.charts.hard;
    const at = [...new Set(notes.map((n) => n.time))];
    const chords = at.filter((time) => notes.filter((n) => n.time === time).length > 1);
    for (const time of chords) {
      const i = at.indexOf(time);
      expect(Math.min(time - (at[i - 1] ?? -9), (at[i + 1] ?? 999) - time)).toBeGreaterThan(0.25);
    }
    chords.slice(1).forEach((time, i) => expect(time - chords[i]).toBeGreaterThan(0.38));
  });

  it('rewards steady but human hands on hard', () => {
    const { notes } = song.charts.hard;
    const judge = new Judge(notes);
    const score = new Score(notes.length);
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const sway = () => (random() + random() + random() - 1.5) * 0.045;
    const acts = notes.flatMap((n) => { const at = n.time + 0.012 + sway(); return [[at, 0, n.lane], [at + Math.max(n.duration - 0.03, 0.05), 1, n.lane]]; });
    acts.sort((a, b) => a[0] - b[0]);
    for (const [time, up, lane] of acts) (up ? judge.release(lane, time) : judge.press(lane, time)).forEach((e) => score.apply(e));
    judge.advance(999).forEach((e) => score.apply(e));
    expect(score.summary().accuracy).toBeGreaterThan(0.95);
    expect(score.summary().counts.miss).toBe(0);
  });

  it.each(LEVELS)('can be played flawlessly on %s and finishes', (level) => {
    const { notes } = song.charts[level];
    const judge = new Judge(notes);
    const score = new Score(notes.length);
    const acts = notes.flatMap((n) => [[n.time, 0, n.lane], ...(n.duration ? [[n.time + n.duration - 0.05, 1, n.lane]] : [])]);
    acts.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    for (const [time, up, lane] of acts) (up ? judge.release(lane, time) : judge.press(lane, time)).forEach((e) => score.apply(e));
    expect(judge.finished).toBe(true);
    expect(score.summary()).toMatchObject({ score: 1000000, rank: 'S', fullCombo: true });
  });
});

describe('the march in the Prelude in G minor', () => {
  const { charts } = unpackSong(read('rachmaninoff-g-minor/song.json'));
  it.each(['hard'])('asks for its three quick chords as three taps of one key on %s', (level) => {
    const { notes } = charts[level];
    const at = [...new Set(notes.map((n) => n.time))];
    const keys = (time) => notes.filter((n) => n.time === time).map((n) => n.lane);
    const triples = at.map((_, i) => at.slice(i, i + 3)).filter(([a, b, c], i) => c - b < 0.16 && b - a < 0.16
      && !(a - at[i - 1] < 0.2) && !(at[i + 3] - c < 0.2));
    expect(triples.length).toBeGreaterThan(50);
    for (const [a, b, c] of triples) expect([...keys(a), ...keys(b), ...keys(c)]).toEqual(Array(3).fill(keys(a)[0]));
  });
});

describe('storage', () => {
  const memory = () => {
    const map = new Map();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  };
  it('keeps the better of two performances across visits', () => {
    const disk = memory();
    const first = new Store(disk);
    expect(first.record('x', 'easy', { score: 10, accuracy: 0.9, rank: 'A', maxCombo: 3 })).toBe(true);
    expect(first.record('x', 'easy', { score: 5, accuracy: 0.8, rank: 'B', maxCombo: 2 })).toBe(false);
    expect(new Store(disk).bestFor('x', 'easy').score).toBe(10);
  });
  it('sets aside scores from the old normal and hard charts, and keeps easy ones', () => {
    const disk = memory();
    const best = { x: { easy: { score: 10 }, hard: { score: 9 } }, y: { normal: { score: 8 } } };
    disk.setItem('cadence.v1', JSON.stringify({ best }));
    const store = new Store(disk);
    expect(store.bestFor('x', 'easy').score).toBe(10);
    expect(store.bestFor('x', 'hard')).toBe(null);
    store.record('x', 'hard', { score: 3 });
    const again = new Store(disk);
    expect(again.bestFor('x', 'hard').score).toBe(3);
    expect(again.earlier).toEqual(best);
  });
  it('survives corrupt data', () => {
    const disk = memory();
    disk.setItem('cadence.v1', '{oops');
    expect(new Store(disk).settings.keys).toHaveLength(4);
  });
});
