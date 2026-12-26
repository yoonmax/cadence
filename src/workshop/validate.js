// Says in plain words what is wrong with a chart, and mends what can be mended without
// deciding anything for its author.

import { CLOSEST } from './chart.js';

const SAME = 0.001;          // notes this close in time are pressed together
const DOUBLE = 0.03;         // a second note this close on the same key is a slip of the hand

const at = (time) => {
  const t = Math.max(0, time);
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
};
const key = (lane) => `key ${lane + 1}`;
const usable = (n) => Number.isFinite(n.time) && Number.isInteger(n.lane) && n.lane >= 0 && n.lane < 4 && Number.isFinite(n.duration ?? 0) && (n.duration ?? 0) >= 0;
const sorted = (notes) => notes.map((note, index) => ({ note, index })).sort((a, b) => a.note.time - b.note.time || a.note.lane - b.note.lane);

// `index` is the note's place in `chart.notes`; `id` is passed on where notes carry one.
export function check(chart, { duration = Infinity } = {}) {
  const found = [];
  const report = (kind, index, text) => {
    const note = chart.notes[index];
    const time = Number.isFinite(note.time) ? note.time : 0;
    found.push({ kind, index, time, text: `${text} at ${at(time)}`, ...(note.id === undefined ? {} : { id: note.id }) });
  };
  const last = [null, null, null, null];
  const chords = new Map();
  let together = [];
  chart.notes.forEach((note, index) => {
    if (!usable(note)) report('outside', index, 'a note has no proper time or key');
    else if (note.chord) chords.set(note.chord, [...(chords.get(note.chord) ?? []), index]);
  });
  for (const { note, index } of sorted(chart.notes)) {
    if (!usable(note)) continue;
    const end = note.time + (note.duration ?? 0);
    if (note.time < 0 || end > duration) report('outside', index, `a note on ${key(note.lane)} is outside the piece`);
    const before = last[note.lane];
    if (before) {
      const apart = note.time - before.time;
      if (apart < DOUBLE) report('overlap', index, `two notes on top of each other on ${key(note.lane)}`);
      else if (before.duration && note.time <= before.time + before.duration) report('inside-hold', index, `a note on ${key(note.lane)} starts inside a hold`);
      else if (apart < CLOSEST || (before.duration && note.time - (before.time + before.duration) < CLOSEST - DOUBLE)) {
        report('too-close', index, `two notes on ${key(note.lane)} are too close to play`);
      }
    }
    last[note.lane] = note;
    together = together.filter((t) => note.time - t <= SAME);
    together.push(note.time);
    if (together.length === 3) report('three', index, 'three or more notes at once');
  }
  for (const pair of chords.values()) {
    const [a, b] = pair.map((i) => chart.notes[i]);
    if (pair.length !== 2 || Math.abs(a.time - b.time) > SAME || a.lane === b.lane) report('partner', pair[0], 'a chord is missing its partner');
  }
  return found.sort((a, b) => a.time - b.time);
}

// Safe mends only: doubled notes, third notes and notes outside the piece are removed, holds
// are shortened to make room, and chords without a partner become single notes.
export function repair(chart, { duration = Infinity } = {}) {
  let fixed = 0;
  const notes = [];
  const last = [null, null, null, null];
  for (const { note } of sorted(chart.notes)) {
    if (!usable(note) || note.time < 0 || note.time > duration) {
      fixed += 1;
      continue;
    }
    const copy = { ...note, duration: note.duration ?? 0, chord: note.chord ?? 0 };
    const before = last[copy.lane];
    const full = notes.length > 1 && copy.time - notes[notes.length - 2].time <= SAME;
    if ((before && copy.time - before.time < DOUBLE) || full) {
      fixed += 1;
      continue;
    }
    if (before?.duration && copy.time - (before.time + before.duration) < CLOSEST) {
      const room = copy.time - before.time - CLOSEST;
      before.duration = room >= 0.1 ? Math.floor(room * 1000) / 1000 : 0;
      fixed += 1;
    }
    if (copy.time + copy.duration > duration) {
      copy.duration = Math.max(0, Math.floor((duration - copy.time) * 1000) / 1000);
      fixed += 1;
    }
    notes.push(copy);
    last[copy.lane] = copy;
  }
  const chords = new Map();
  for (const note of notes) if (note.chord) chords.set(note.chord, [...(chords.get(note.chord) ?? []), note]);
  for (const pair of chords.values()) {
    const [a, b] = pair;
    if (pair.length === 2 && Math.abs(a.time - b.time) <= SAME && a.lane !== b.lane) continue;
    for (const note of pair) note.chord = 0;
    fixed += 1;
  }
  const mended = { ...chart, notes };
  return { chart: mended, fixed, left: check(mended, { duration }) };
}
