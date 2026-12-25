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
  'canon-in-d': 'D3 A2 B2 F#2 G2 D2 G2 A2 F#5 E5 D5 C#5 B4 A4 B4 C#5',
};

describe.each(library.map((s) => [s.id]))('%s', (id) => {
  const song = unpackSong(read(`${id}/song.json`));

  it('carries complete metadata and a licensed source', () => {
    for (const field of ['title', 'composer', 'key', 'meter', 'bpm', 'duration', 'extent']) expect(song[field]).toBeTruthy();
    expect(song.source.license).toMatch(/Public Domain|CC BY|CC0/);
    expect(song.source.url).toMatch(/^https:\/\/(www\.mutopiaproject\.org|musescore\.com\/user)\//);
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
      expect(Math.min(...n.tones.map((t) => Math.abs(song.melody[t].time - n.time)))).toBeLessThan(0.02);
      free[n.lane] = n.time + n.duration;
      previous = n.time;
    }
    expect(notes.at(-1).time).toBeLessThan(song.duration);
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
  it('survives corrupt data', () => {
    const disk = memory();
    disk.setItem('cadence.v1', '{oops');
    expect(new Store(disk).settings.keys).toHaveLength(4);
  });
});
