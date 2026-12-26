// Writes easy, normal and hard charts from what analyze.js heard. The same audio always gives
// the same charts. The arrangement rules follow those of the built-in recordings.

import { LEVELS } from '../game/song.js';

// `rate` is presses a second over the whole piece, `gap` the closest two presses may come,
// `beat`, `half` and `fine` how much an attack on that part of the beat is favoured.
export const ARRANGE = {
  easy: { rate: 1.28, gap: 0.55, beat: 0.9, half: 0.2, fine: null },
  normal: { rate: 2.32, gap: 0.25, beat: 0.6, half: 0.3, fine: 1.1 },
  hard: { rate: 3.8, gap: 0.1, beat: 0.35, half: 0.2, fine: 0, chords: true, glides: true },
};

export const CLOSEST = 0.11; // the nearest two notes on one key may ever be
const QUICK = 0.2;           // closer than this, one finger is not asked twice
const STREAM = 0.118;        // notes closer than this make a stream that tires the hands
const LONG_STREAM = 12;
const HOLD = 0.8;           // the shortest sound worth holding
const HOLD_MOST = 4;
const HOLD_REST = 0.2;       // room after a hold before the next press
const CHORD_ROOM = 0.26;
const CHORD_APART = 0.95;
const GLIDE_APART = 10;      // seconds between two glides

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const round = (x, places) => Math.round(x * 10 ** places) / 10 ** places;

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stars out of ten, from presses a second overall and at the busiest.
export function rate(notes) {
  if (!notes.length) return 1;
  let busiest = 0;
  for (let i = 0, j = 0; i < notes.length; i += 1) {
    while (j < notes.length && notes[j].time < notes[i].time + 5) j += 1;
    busiest = Math.max(busiest, (j - i) / 5);
  }
  const overall = notes.length / Math.max(notes[notes.length - 1].time - notes[0].time, 5);
  return clamp(Math.round(2.1 * ((overall + busiest) / 2) ** 0.75), 1, 10);
}

// Whether the piece swings in threes between its beats rather than in halves and quarters.
function inThrees({ beats, onsets }) {
  let thirds = 0;
  let quarters = 0;
  let i = 0;
  for (const onset of onsets) {
    while (i + 2 < beats.length && beats[i + 1] <= onset.time) i += 1;
    const span = beats[i + 1] - beats[i];
    const part = (onset.time - beats[i]) / span;
    if (part < 0 || part > 1) continue;
    for (const at of [1 / 3, 2 / 3]) if (Math.abs(part - at) * span < 0.025) thirds += onset.strength;
    for (const at of [0.25, 0.5, 0.75]) if (Math.abs(part - at) * span < 0.025) quarters += onset.strength;
  }
  return thirds > 4 && thirds > quarters * 1.6;
}

// Every attack that could be a press. Where the beat is clear it is set on the grid it was
// played to; where it is not, it stays where it was heard.
function candidates(analysis) {
  const { beats, onsets, duration, downbeat = 0, confidence = 0 } = analysis;
  const gridded = confidence > 0.2 && beats.length > 3;
  const parts = gridded && inThrees(analysis) ? 3 : 4;
  const found = new Map();
  let i = 0;
  for (const onset of onsets) {
    let time = onset.time;
    let part = -1;
    let beat = -1;
    if (gridded) {
      while (i + 2 < beats.length && beats[i + 1] <= onset.time) i += 1;
      const span = beats[i + 1] - beats[i];
      const slot = Math.round(((onset.time - beats[i]) / span) * parts);
      const at = beats[i] + (slot / parts) * span;
      if (Math.abs(at - onset.time) > Math.min(0.045, span / parts / 2)) continue;
      time = at;
      beat = i + Math.floor(slot / parts);
      part = ((slot % parts) + parts) % parts;
    }
    if (time < 0.05 || time > duration - 0.4) continue;
    const key = gridded ? `${beat} ${part}` : time;
    if (found.has(key) && found.get(key).strength >= onset.strength) continue;
    found.set(key, {
      time,
      strength: onset.strength,
      low: onset.low ?? 0,
      high: onset.high ?? 0,
      pitch: onset.pitch ?? 60,
      sustain: onset.sustain ?? 0,
      // 0 on the beat, 1 halfway, 2 finer; -1 where there is no grid to speak of.
      place: part < 0 ? -1 : part === 0 ? 0 : parts === 4 && part === 2 ? 1 : 2,
      first: part === 0 && (((beat - downbeat) % 4) + 4) % 4 === 0,
    });
  }
  return [...found.values()].sort((a, b) => a.time - b.time);
}

// The loudness around a moment, from 0 to 1, so quiet passages ask for less.
function swell({ level }) {
  if (!level?.values.length) return () => 1;
  const { values, rate: each } = level;
  const sums = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i += 1) sums[i + 1] = sums[i] + values[i];
  return (time) => {
    const from = clamp(Math.round((time - 2) * each), 0, values.length - 1);
    const to = clamp(Math.round((time + 2) * each), from + 1, values.length);
    return (sums[to] - sums[from]) / (to - from);
  };
}

// The weightiest set of moments that never come closer than `gap`.
function choose(list, weights, gap) {
  const best = new Float64Array(list.length + 1);
  const back = new Int32Array(list.length);
  const take = new Uint8Array(list.length);
  let j = 0;
  for (let i = 0; i < list.length; i += 1) {
    while (j < i && list[j].time <= list[i].time - gap * 0.97) j += 1;
    back[i] = j;
    const gain = weights[i] + best[j];
    if (gain > best[i]) {
      take[i] = 1;
      best[i + 1] = gain;
    } else best[i + 1] = best[i];
  }
  const chosen = [];
  for (let i = list.length - 1; i >= 0;) {
    if (take[i]) {
      chosen.push(list[i]);
      i = back[i] - 1;
    } else i -= 1;
  }
  return chosen.reverse();
}

function pickPresses(list, rules, loud, activity) {
  const allowed = list.filter((c) => c.place < 2 || (rules.fine !== null && c.strength >= rules.fine));
  if (!allowed.length) return [];
  const span = allowed[allowed.length - 1].time - allowed[0].time;
  const wanted = Math.max(1, Math.round(rules.rate * activity * Math.max(span, 1)));
  const values = allowed.map((c) => {
    const metre = c.place === 0 ? rules.beat + (c.first ? 0.25 : 0) : c.place === 1 ? rules.half : 0;
    return (c.strength + metre + Math.min(c.sustain, 1) * 0.15) * (0.55 + 0.6 * loud(c.time));
  });
  // A higher bar lets fewer through: search for the one that gives the wanted number.
  let low = 0;
  let high = 4;
  let chosen = [];
  for (let step = 0; step < 24; step += 1) {
    const bar = (low + high) / 2;
    chosen = choose(allowed, values.map((v) => v - bar), rules.gap);
    if (chosen.length > wanted) low = bar;
    else if (chosen.length < wanted) high = bar;
    else break;
  }
  return chosen;
}

// In long streams too fast to keep up, every second beat keeps only alternate notes.
function letBreathe(chosen) {
  const out = [];
  let run = [];
  const close = () => {
    out.push(...(run.length < LONG_STREAM ? run : run.filter((_, i) => i % 8 < 4 || i % 2 === 0)));
    run = [];
  };
  for (const c of chosen) {
    if (run.length && c.time - run[run.length - 1].time >= STREAM) close();
    run.push(c);
  }
  close();
  return out;
}

// What moving from one key to the next costs, given how the tune moved.
function step(from, to, rise, apart) {
  const move = to - from;
  let cost = 0;
  if (rise === 0) cost = move === 0 ? 0.2 : 0.7;
  else {
    const want = (Math.abs(rise) <= 4 ? 1 : Math.abs(rise) <= 9 ? 2 : 3) * Math.sign(rise);
    cost = Math.abs(move - want) * 0.6 + (move && Math.sign(move) !== Math.sign(rise) ? 1 : 0);
  }
  if (move === 0) cost += 1 + (apart < 0.35 ? 2 : 0) + (apart < QUICK ? 30 : 0);
  // Quick notes pass from hand to hand.
  if (apart < 0.25 && (from < 2) === (to < 2)) cost += 0.8;
  return cost;
}

// The cheapest walk across the keys that follows the contour of one phrase.
function walk(group, before, rank, roll) {
  const table = [];
  const trail = [];
  for (let i = 0; i < group.length; i += 1) {
    const head = group[i];
    const previous = i ? group[i - 1] : before;
    const row = new Array(4);
    const source = new Array(4);
    for (let lane = 0; lane < 4; lane += 1) {
      let base = 0;
      let from = 0;
      if (i) {
        base = Infinity;
        for (let a = 0; a < 4; a += 1) {
          const value = table[i - 1][a] + step(a, lane, head.pitch - previous.pitch, head.time - previous.time);
          if (value < base) {
            base = value;
            from = a;
          }
        }
      } else if (previous) base = 0.6 * step(previous.lane, lane, head.pitch - previous.pitch, head.time - previous.time);
      // A chord needs a key below it.
      const place = 0.45 * Math.abs(lane - rank(head.pitch) * 3) + (head.chord && lane === 0 ? 1e6 : 0);
      row[lane] = base + place + roll() * 0.2;
      source[lane] = from;
    }
    table.push(row);
    trail.push(source);
  }
  let lane = table[table.length - 1].indexOf(Math.min(...table[table.length - 1]));
  for (let i = group.length - 1; i >= 0; i -= 1) {
    group[i].lane = lane;
    lane = trail[i][lane];
  }
}

function assignLanes(heads, phrases, roll) {
  const pitches = heads.map((h) => h.pitch).sort((a, b) => a - b);
  const overall = (pitch) => {
    let low = 0;
    let high = pitches.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (pitches[mid] < pitch) low = mid + 1;
      else high = mid;
    }
    return low / pitches.length;
  };
  // A phrase that comes round again is laid out the same way.
  const memory = new Map();
  let before = null;
  let at = 0;
  let part = 0;
  while (at < heads.length) {
    while (part < phrases.length && phrases[part] <= heads[at].time + 0.01) part += 1;
    const until = phrases[part] ?? Infinity;
    let end = at + 1;
    while (end < heads.length && heads[end].time < until - 0.01 && end - at < 64) end += 1;
    const group = heads.slice(at, end);
    at = end;
    let low = Infinity;
    let high = -Infinity;
    for (const h of group) {
      low = Math.min(low, h.pitch);
      high = Math.max(high, h.pitch);
    }
    const key = group.map((h) => `${Math.round((h.time - group[0].time) * 16)}.${Math.round((h.pitch - group[0].pitch) / 3)}.${h.chord ? 1 : 0}`).join(' ');
    const kept = memory.get(key);
    if (kept && group.length > 2) group.forEach((h, i) => { h.lane = kept[i]; });
    else {
      const span = Math.max(high - low, 5);
      walk(group, before, (p) => 0.7 * (0.5 + (p - (low + high) / 2) / span) + 0.3 * overall(p), roll);
      memory.set(key, group.map((h) => h.lane));
    }
    before = group[group.length - 1];
  }
}

// No quick repeats on one finger, and no long hammering of one key.
function spareFingers(heads) {
  let run = 1;
  for (let i = 1; i < heads.length; i += 1) {
    const h = heads[i];
    const p = heads[i - 1];
    const apart = h.time - p.time;
    run = h.lane === p.lane && apart < 0.6 ? run + 1 : 1;
    if (h.lane === p.lane && (apart < QUICK || run > 4)) {
      const next = heads[i + 1];
      const soon = next && next.time - h.time < QUICK ? next.lane : -1;
      const options = [0, 1, 2, 3].filter((l) => l !== p.lane && l !== soon && !(h.chord && l === 0));
      options.sort((a, b) => Math.abs(a - h.lane) - Math.abs(b - h.lane));
      h.lane = options[0];
      run = 1;
    }
  }
}

function addGlides(heads) {
  let tag = 0;
  let until = -Infinity;
  let run = [];
  let direction = 0;
  const plain = (h) => !h.duration && !h.chord;
  const close = () => {
    if (run.length >= 3 && run[0].time >= until) {
      tag += 1;
      for (const h of run) h.glide = tag;
      until = run[run.length - 1].time + GLIDE_APART;
    }
  };
  for (const h of heads) {
    const p = run[run.length - 1];
    const move = p ? h.lane - p.lane : 0;
    if (p && plain(p) && plain(h) && Math.abs(move) === 1 && h.time - p.time <= 0.45 && (direction === 0 || direction === move)) {
      run.push(h);
      direction = move;
    } else {
      close();
      run = [h];
      direction = 0;
    }
  }
  close();
}

// Both hands meet on accents, and only with room around them. A strong downbeat in an even
// stream makes its own room by letting go of what falls between the beats beside it.
function markChords(heads) {
  const beside = (h, i) => [heads[i - 1], heads[i + 1]].filter((n) => n && Math.abs(n.time - h.time) < CHORD_ROOM);
  const accent = (h) => h.strength + 0.3 * Math.min(h.low, 1) + 0.2 * Math.min(h.high, 1) + (h.first ? 0.3 : 0);
  const worth = new Map();
  const open = heads.filter((h, i) => {
    const near = beside(h, i);
    if (h.place > 1 || h.strength < 0.75 || (near.length && !(h.first && near.every((n) => n.place > 0)))) return false;
    worth.set(h, accent(h) + (near.length ? 0 : 0.5));
    return true;
  });
  const spaced = choose(open, open.map((h) => worth.get(h)), CHORD_APART);
  spaced.sort((a, b) => worth.get(b) - worth.get(a));
  const cleared = new Set();
  for (const h of spaced.slice(0, Math.round(heads.length * 0.08))) {
    h.chord = 1;
    for (const n of beside(h, heads.indexOf(h))) cleared.add(n);
  }
  return heads.filter((h) => !cleared.has(h));
}

function arrange(chosen, level, { phrases, duration }, roll) {
  const rules = ARRANGE[level];
  let heads = chosen.map((c) => ({ ...c, lane: 0, duration: 0, chord: 0, glide: 0 }));
  if (!heads.length) return [];
  if (rules.chords) heads = markChords(heads);
  heads.forEach((h, i) => {
    const next = heads[i + 1]?.time ?? duration;
    const end = Math.min(h.time + h.sustain, next - HOLD_REST, h.time + HOLD_MOST, duration - 0.15);
    if (end - h.time >= HOLD) h.duration = end - h.time;
  });
  assignLanes(heads, phrases, roll);
  spareFingers(heads);
  if (rules.glides) addGlides(heads);

  const notes = [];
  let chord = 0;
  for (const h of heads) {
    const note = { time: round(h.time, 4), lane: h.lane, duration: round(h.duration, 3), chord: 0, glide: h.glide };
    if (h.chord) {
      chord += 1;
      note.chord = chord;
      const wide = h.lane >= 2 && roll() < 0.6;
      notes.push({ ...note, lane: h.lane - (wide ? 2 : 1) });
    }
    notes.push(note);
  }
  return notes;
}

// Busier music and quicker beats carry a few more presses, sparser and slower ones fewer.
function activityOf(list, { bpm = 130 }) {
  if (list.length < 2) return 1;
  const clear = list.filter((c) => c.place < 2 && c.strength > 0.5).length;
  const each = clear / Math.max(1, list[list.length - 1].time - list[0].time);
  return clamp((each / 2.4) ** 0.35 * (bpm / 130) ** 0.5, 0.7, 1.15);
}

export function generate(analysis) {
  const list = candidates(analysis);
  const loud = swell(analysis);
  const activity = activityOf(list, analysis);
  const charts = {};
  LEVELS.forEach((level, i) => {
    let chosen = pickPresses(list, ARRANGE[level], loud, activity);
    if (level === 'hard') chosen = letBreathe(chosen);
    const notes = arrange(chosen, level, analysis, random((analysis.hash ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0));
    charts[level] = { stars: rate(notes), notes };
  });
  return charts;
}
