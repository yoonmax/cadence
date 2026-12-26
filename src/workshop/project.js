// The editor's document: three charts, a beat grid and the piece's name and colours. Nothing
// in it is changed in place, so every step of history is simply the document as it was.

import { fingerprint } from '../game/replay.js';
import { LEVELS } from '../game/song.js';
import { generate, rate } from './chart.js';
import { check, repair } from './validate.js';

export const MOTIFS = ['rays', 'moon', 'tide', 'orbit', 'steps', 'weave'];
export const PALETTES = [
  ['#F2C9A8', '#EDB4C4'], ['#C9B8EE', '#E6B9CF'], ['#A9C8F2', '#B9B4EE'], ['#A6E0D2', '#A9C6F0'],
  ['#F4DBA4', '#F0B8A6'], ['#BCCBF5', '#D9BDEB'], ['#B5E0EA', '#BFC3F2'], ['#D8E6A4', '#A8D9BE'],
];
export const DIVISIONS = [0, 1, 2, 3, 4, 6, 8, 12, 16];   // steps to a beat; 0 is free

const FORMAT = 'cadence-chart';
const HISTORY = 500;
const SAME = 0.001;
const SHORTEST_HOLD = 0.1;
const MOST_NOTES = 6000;
const MOST_TEXT = 4e6;
const LONGEST = 720;
const NAME = 80;

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const round = (x, places) => Math.round(x * 10 ** places) / 10 ** places;
const byTime = (a, b) => a.time - b.time || a.lane - b.lane;
const wordsOf = (value) => (typeof value === 'string' ? value : '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, NAME);
const colour = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function cleanMeta(patch, base) {
  const meta = { ...base };
  if (wordsOf(patch?.title)) meta.title = wordsOf(patch.title);
  if (typeof patch?.composer === 'string') meta.composer = wordsOf(patch.composer);
  if (Array.isArray(patch?.palette) && patch.palette.length === 2 && patch.palette.every(colour)) meta.palette = [...patch.palette];
  if (MOTIFS.includes(patch?.motif)) meta.motif = patch.motif;
  return meta;
}

// Beats of an even tempo across the whole piece, one of them at `first` and starting a bar.
function gridFor(bpm, first, duration) {
  const period = 60 / bpm;
  const start = first - Math.floor(first / period) * period;
  const beats = [];
  for (let i = 0; start + i * period <= duration; i += 1) beats.push(start + i * period);
  const downbeat = (((Math.round((first - start) / period)) % 4) + 4) % 4;
  return { bpm, beats, downbeat, phrases: beats.filter((_, i) => i >= downbeat && (i - downbeat) % 16 === 0 && i < beats.length - 4) };
}

// Tapped moments in seconds to a tempo and the place of one beat. Null until there are four.
export function tapTempo(times) {
  if (!Array.isArray(times) || times.length < 4) return null;
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const usual = gaps[gaps.length >> 1];
  if (!(usual > 0.15 && usual < 2.5)) return null;
  // Each tap is counted in beats, so a skipped one does not slow the reading.
  let beat = 0;
  const places = times.map((t, i) => {
    if (i) beat += Math.max(1, Math.round((t - times[i - 1]) / usual));
    return beat;
  });
  const n = times.length;
  const meanPlace = places.reduce((a, b) => a + b, 0) / n;
  const meanTime = times.reduce((a, b) => a + b, 0) / n;
  let over = 0;
  let under = 0;
  for (let i = 0; i < n; i += 1) {
    over += (places[i] - meanPlace) * (times[i] - meanTime);
    under += (places[i] - meanPlace) ** 2;
  }
  const period = over / under;
  return { bpm: round(60 / period, 2), first: Math.max(0, meanTime - meanPlace * period) };
}

export class Project {
  constructor({ analysis, charts, meta = {}, saved = null }) {
    this.analysis = analysis;
    this.hash = analysis.hash >>> 0;
    this.id = saved?.id ?? `my-${this.hash.toString(16).padStart(8, '0')}`;
    this.duration = analysis.duration;
    this.level = 'normal';
    this.audio = null;
    this.buffer = null;
    this.serial = 0;
    this.chords = 0;
    this.glides = 0;
    this.past = [];
    this.future = [];
    this.depth = 0;
    this.before = null;
    this.version = 0;
    this.listeners = new Set();
    const base = { title: 'untitled', composer: '', palette: [...PALETTES[this.hash % PALETTES.length]], motif: MOTIFS[(this.hash >>> 8) % MOTIFS.length] };
    this.state = saved ? this.fromSong(saved, cleanMeta(meta, cleanMeta(saved, base))) : {
      meta: cleanMeta(meta, base),
      bpm: analysis.bpm,
      beats: analysis.beats,
      downbeat: analysis.downbeat,
      phrases: analysis.phrases,
      charts: Object.fromEntries(LEVELS.map((level) => [level, this.adopt((charts ?? generate(analysis))[level].notes)])),
    };
    // A piece that has never been kept counts as unsaved.
    this.kept = saved ? this.state : null;
  }

  fromSong(song, meta) {
    const beats = song.beats.map(([t]) => t);
    const downbeat = Math.max(0, song.beats.findIndex(([, down]) => down));
    return {
      meta,
      bpm: song.bpm,
      beats,
      downbeat,
      phrases: [...song.phrases],
      charts: Object.fromEntries(LEVELS.map((level) => [level, this.adopt(song.charts[level].notes.map(
        ([time, lane, , duration, , chord, glide]) => ({ time, lane, duration, chord, glide }),
      ))])),
    };
  }

  // Gives notes from elsewhere their own ids, and fresh chord and glide numbers.
  adopt(notes) {
    const chords = new Map();
    const glides = new Map();
    const renumber = (map, key, next) => {
      if (!key) return 0;
      if (!map.has(key)) map.set(key, next());
      return map.get(key);
    };
    return this.tidy(notes.map(({ time, lane, duration = 0, chord = 0, glide = 0 }) => ({
      id: (this.serial += 1),
      time,
      lane,
      duration,
      chord: renumber(chords, chord, () => (this.chords += 1)),
      glide: renumber(glides, glide, () => (this.glides += 1)),
    })));
  }

  // Time order; two notes at one moment are a chord; a glide needs company.
  tidy(list) {
    const notes = [...list].sort(byTime);
    const glides = new Map();
    for (const n of notes) if (n.glide) glides.set(n.glide, (glides.get(n.glide) ?? 0) + 1);
    const set = (i, key, value) => {
      if (notes[i][key] !== value) notes[i] = { ...notes[i], [key]: value };
    };
    const used = new Set();
    for (let i = 0; i < notes.length;) {
      let end = i + 1;
      while (end < notes.length && notes[end].time - notes[i].time <= SAME) end += 1;
      let chord = 0;
      if (end - i > 1) {
        chord = [notes[i].chord, notes[i + 1].chord].find((c) => c && !used.has(c)) ?? (this.chords += 1);
        used.add(chord);
      }
      for (let k = i; k < end; k += 1) {
        set(k, 'chord', k < i + 2 ? chord : 0);
        if (notes[k].glide && glides.get(notes[k].glide) < 2) set(k, 'glide', 0);
      }
      i = end;
    }
    return notes;
  }

  get meta() {
    return this.state.meta;
  }

  get bpm() {
    return this.state.bpm;
  }

  get beats() {
    return this.state.beats;
  }

  get downbeat() {
    return this.state.downbeat;
  }

  get phrases() {
    return this.state.phrases;
  }

  // Read only: change them through the operations below.
  notes(level = this.level) {
    return this.state.charts[level];
  }

  note(id, level = this.level) {
    return this.notes(level).find((n) => n.id === id) ?? null;
  }

  setLevel(level) {
    if (!LEVELS.includes(level) || level === this.level) return;
    this.level = level;
    this.announce();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  announce() {
    this.version += 1;
    for (const listener of this.listeners) listener(this);
  }

  commit(state) {
    if (!this.depth) {
      this.past.push(this.state);
      if (this.past.length > HISTORY) this.past.shift();
      this.future.length = 0;
    }
    this.state = state;
    this.announce();
  }

  // Replaces one chart, and counts as a step only if something really changed.
  write(level, list) {
    const notes = this.tidy(list);
    const old = this.notes(level);
    if (notes.length === old.length && notes.every((n, i) => n === old[i])) return false;
    this.commit({ ...this.state, charts: { ...this.state.charts, [level]: notes } });
    return true;
  }

  // Everything between begin() and end(), such as one drag, is undone in one step.
  begin() {
    if (!this.depth) this.before = this.state;
    this.depth += 1;
  }

  end() {
    if (!this.depth) return;
    this.depth -= 1;
    if (this.depth || this.before === this.state) return;
    this.past.push(this.before);
    if (this.past.length > HISTORY) this.past.shift();
    this.future.length = 0;
  }

  cancel() {
    if (!this.depth) return;
    this.depth = 0;
    this.state = this.before;
    this.announce();
  }

  get canUndo() {
    return this.past.length > 0;
  }

  get canRedo() {
    return this.future.length > 0;
  }

  undo() {
    while (this.depth) this.end();
    if (!this.past.length) return false;
    this.future.push(this.state);
    this.state = this.past.pop();
    this.announce();
    return true;
  }

  redo() {
    while (this.depth) this.end();
    if (!this.future.length) return false;
    this.past.push(this.state);
    this.state = this.future.pop();
    this.announce();
    return true;
  }

  get dirty() {
    return this.state !== this.kept;
  }

  saved() {
    this.kept = this.state;
    this.announce();
  }

  timeIn(time) {
    return round(clamp(Number(time) || 0, 0, this.duration - 0.01), 4);
  }

  lengthAt(time, duration) {
    const length = clamp(Number(duration) || 0, 0, Math.min(60, this.duration - time));
    return length < SHORTEST_HOLD ? 0 : Math.floor(length * 1000 + 1e-6) / 1000;
  }

  // Resolves to the id of the note now at that place, new or already there.
  add({ time, lane, duration = 0, glide = 0 }, level = this.level) {
    const at = this.timeIn(time);
    const key = clamp(Math.round(lane), 0, 3);
    const there = this.notes(level).find((n) => n.lane === key && Math.abs(n.time - at) < 0.02);
    if (there) return there.id;
    const id = (this.serial += 1);
    this.write(level, [...this.notes(level), { id, time: at, lane: key, duration: this.lengthAt(at, duration), chord: 0, glide }]);
    return id;
  }

  remove(ids, level = this.level) {
    const gone = new Set([ids].flat());
    const left = this.notes(level).filter((n) => !gone.has(n.id));
    const count = this.notes(level).length - left.length;
    if (count) this.write(level, left);
    return count;
  }

  // Shifts a selection together, stopping where its first or last note would leave the piece.
  move(ids, { time = 0, lane = 0 }, level = this.level) {
    const chosen = new Set([ids].flat());
    const picked = this.notes(level).filter((n) => chosen.has(n.id));
    if (!picked.length) return false;
    let [early, late, left, right] = [Infinity, -Infinity, 3, 0];
    for (const n of picked) {
      early = Math.min(early, n.time);
      late = Math.max(late, n.time);
      left = Math.min(left, n.lane);
      right = Math.max(right, n.lane);
    }
    const by = clamp(time, -early, Math.max(0, this.duration - 0.01 - late));
    const across = clamp(Math.round(lane), -left, 3 - right);
    if (!by && !across) return false;
    return this.write(level, this.notes(level).map((n) => {
      if (!chosen.has(n.id)) return n;
      const at = by ? this.timeIn(n.time + by) : n.time;
      return { ...n, time: at, lane: n.lane + across, duration: n.duration && this.lengthAt(at, n.duration) };
    }));
  }

  resize(id, duration, level = this.level) {
    return this.write(level, this.notes(level).map((n) => {
      if (n.id !== id) return n;
      const length = this.lengthAt(n.time, duration);
      return length === n.duration ? n : { ...n, duration: length };
    }));
  }

  setLane(id, lane, level = this.level) {
    const key = clamp(Math.round(lane), 0, 3);
    return this.write(level, this.notes(level).map((n) => (n.id === id && n.lane !== key ? { ...n, lane: key } : n)));
  }

  // On: gives a note a partner on another key, and returns its id. Off: removes the partner.
  chord(id, on = true, level = this.level) {
    const note = this.note(id, level);
    if (!note) return null;
    const partner = this.notes(level).find((n) => n.id !== id && Math.abs(n.time - note.time) <= SAME);
    if (!on) {
      if (partner) this.remove(partner.id, level);
      return null;
    }
    if (partner) return partner.id;
    const lane = note.lane >= 2 ? note.lane - 2 : note.lane + 2;
    return this.add({ time: note.time, lane, duration: note.duration }, level);
  }

  glide(ids, on = true, level = this.level) {
    const chosen = new Set([ids].flat());
    if (on && chosen.size < 2) return false;
    const tag = on ? (this.glides += 1) : 0;
    return this.write(level, this.notes(level).map((n) => (chosen.has(n.id) && n.glide !== tag ? { ...n, glide: tag } : n)));
  }

  // The nearest of `division` steps to a beat.
  snap(time, division) {
    const { beats } = this.state;
    if (!division || beats.length < 2) return this.timeIn(time);
    let low = 0;
    let high = beats.length - 2;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (beats[mid] <= time) low = mid;
      else high = mid - 1;
    }
    const step = (beats[low + 1] - beats[low]) / division;
    return this.timeIn(beats[low] + Math.round((time - beats[low]) / step) * step);
  }

  // Returns how many notes moved.
  quantise(ids, division, level = this.level) {
    const chosen = new Set([ids].flat());
    let moved = 0;
    const notes = this.notes(level).map((n) => {
      if (!chosen.has(n.id)) return n;
      const time = this.snap(n.time, division);
      if (time === n.time) return n;
      moved += 1;
      return { ...n, time, duration: n.duration && this.lengthAt(time, n.duration) };
    });
    if (moved) this.write(level, notes);
    return moved;
  }

  // What paste() takes: notes with their times measured from the first of them.
  copy(ids, level = this.level) {
    const chosen = new Set([ids].flat());
    const picked = this.notes(level).filter((n) => chosen.has(n.id));
    return picked.map(({ time, lane, duration, glide }) => ({ after: time - picked[0].time, lane, duration, glide }));
  }

  // Resolves to the ids now at those places, as one step.
  paste(items, time, level = this.level) {
    const notes = [...this.notes(level)];
    const glides = new Map();
    const ids = [];
    for (const item of items) {
      if (!(time + item.after < this.duration)) continue;
      const at = this.timeIn(time + item.after);
      const lane = clamp(Math.round(item.lane), 0, 3);
      const there = notes.find((n) => n.lane === lane && Math.abs(n.time - at) < 0.02);
      if (there) {
        ids.push(there.id);
        continue;
      }
      if (item.glide && !glides.has(item.glide)) glides.set(item.glide, (this.glides += 1));
      const id = (this.serial += 1);
      notes.push({ id, time: at, lane, duration: this.lengthAt(at, item.duration), chord: 0, glide: glides.get(item.glide) ?? 0 });
      ids.push(id);
    }
    this.write(level, notes);
    return ids;
  }

  setMeta(patch) {
    const meta = cleanMeta(patch, this.meta);
    if (JSON.stringify(meta) !== JSON.stringify(this.meta)) this.commit({ ...this.state, meta });
  }

  // A new grid. Notes stay where they are: quantise() or regenerate() moves them.
  setTempo(bpm, first = this.beats[this.downbeat] ?? 0) {
    if (!(bpm >= 30 && bpm <= 330)) return false;
    this.commit({ ...this.state, ...gridFor(bpm, this.timeIn(first), this.duration), chosen: true });
    return true;
  }

  // Writes charts afresh from what was heard, on the present grid. All three without a level.
  regenerate(level) {
    const { bpm, beats, downbeat, phrases } = this.state;
    // A tempo given by hand is trusted, however unsure the listening was.
    const confidence = this.state.chosen ? 1 : this.analysis.confidence;
    const made = generate({ ...this.analysis, bpm, beats, downbeat, phrases, confidence });
    const charts = { ...this.state.charts };
    for (const each of level ? [level] : LEVELS) charts[each] = this.adopt(made[each].notes);
    this.commit({ ...this.state, charts });
  }

  // Problems in words; `id` names the note at fault.
  check(level = this.level) {
    return check({ notes: this.notes(level) }, { duration: this.duration });
  }

  // Returns how many things were mended.
  repair(level = this.level) {
    const { chart, fixed } = repair({ notes: this.notes(level) }, { duration: this.duration });
    if (fixed) this.write(level, chart.notes);
    return fixed;
  }

  // The piece in the shapes the game keeps: a packed song file and its library entry.
  toSong() {
    const { meta, bpm, beats, downbeat, phrases } = this.state;
    const duration = round(this.duration, 3);
    const heard = this.analysis.onsets.filter((o) => o.time < this.duration);
    const melody = heard.map((o) => [
      round(o.time, 4), round(clamp(o.sustain || 0.25, 0.15, 6), 3), o.pitch ?? 60, Math.round(40 + 65 * clamp(o.strength, 0, 1)), 0, 0,
    ]);
    if (!melody.length) melody.push([0, 0.3, 60, 60, 0, 0]);
    const charts = {};
    for (const level of LEVELS) {
      const notes = this.notes(level);
      // Each sound belongs to the last press at or before it; of a chord, to its upper key.
      const tones = notes.map(() => []);
      for (let m = 0, i = 0; notes.length && m < melody.length; m += 1) {
        while (i + 1 < notes.length && notes[i + 1].time <= melody[m][0] + 0.03) i += 1;
        tones[i].push(m);
      }
      const chords = new Map();
      const glides = new Map();
      const number = (map, key) => {
        if (!key) return 0;
        if (!map.has(key)) map.set(key, map.size + 1);
        return map.get(key);
      };
      charts[level] = {
        stars: rate(notes),
        notes: notes.map((n, i) => [n.time, n.lane, n.duration ? 1 : 0, n.duration, tones[i], number(chords, n.chord), number(glides, n.glide)]),
      };
    }
    const beat = 60 / bpm;
    const pulses = [];
    for (const o of heard) {
      if ((o.low ?? 0) > 0.6 && o.time - (pulses[pulses.length - 1]?.[0] ?? -1) > 0.09) pulses.push([round(o.time, 3), 36, Math.round(38 + 62 * Math.min(o.low, 1))]);
    }
    const about = {
      id: this.id,
      title: meta.title,
      composer: meta.composer,
      short: meta.composer || meta.title,
      work: '',
      meter: '4/4',
      extent: 'your own file',
      palette: [...meta.palette],
      motif: meta.motif,
      shelf: 'yours',
      recording: true,
      bpm,
      duration,
    };
    const chart = {
      version: 2,
      ...about,
      countPulse: round(beat * (beat < 0.5 ? 2 : 1), 4),
      length: duration,
      samples: [],
      ending: [],
      melody,
      charts,
      beats: beats.map((t, i) => [round(t, 3), (((i - downbeat) % 4) + 4) % 4 === 0 ? 1 : 0]),
      pulses,
      phrases: phrases.map((t) => round(t, 3)),
    };
    let low = Infinity;
    let high = -Infinity;
    for (const [, , midi] of melody) {
      low = Math.min(low, midi);
      high = Math.max(high, midi);
    }
    const every = Math.max(1, Math.floor(melody.length / 90));
    const contour = melody.filter((_, i) => i % every === 0).map(([t, , midi]) => [
      round(t / this.duration, 4), high > low ? round((midi - low) / (high - low), 3) : 0.5,
    ]);
    const each = (f) => Object.fromEntries(LEVELS.map((level) => [level, f(charts[level])]));
    const entry = {
      ...about,
      stars: each((c) => c.stars),
      counts: each((c) => c.notes.length),
      contour: contour.length > 1 ? contour : [[0, 0.5], [1, 0.5]],
      fingerprints: each((c) => fingerprint(c.notes)),
    };
    return { chart, entry };
  }

  // A chart file: timing, keys and names. It never holds audio.
  export() {
    const { meta, bpm, beats, downbeat, phrases, charts } = this.state;
    return JSON.stringify({
      format: FORMAT,
      version: 1,
      about: 'chart data only. it holds no audio, so you need the same audio file to play it.',
      audio: { hash: this.hash.toString(16).padStart(8, '0'), duration: round(this.duration, 3) },
      meta,
      bpm,
      downbeat,
      beats: beats.map((t) => round(t, 4)),
      phrases: phrases.map((t) => round(t, 4)),
      charts: Object.fromEntries(LEVELS.map((level) => [level, charts[level].map((n) => [n.time, n.lane, n.duration, n.chord, n.glide])])),
    });
  }

  // The text may come from anywhere. Resolves to `{ ok, mismatch, reason, dropped }`; a chart
  // made for other audio is refused unless `force` is given. One step of undo.
  import(text, { force = false } = {}) {
    const refuse = (reason, more) => ({ ok: false, mismatch: false, dropped: 0, reason, ...more });
    const unreadable = 'this is not a cadence chart file, or it is damaged.';
    if (typeof text !== 'string' || text.length > MOST_TEXT) return refuse(unreadable);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return refuse(unreadable);
    }
    if (data?.format !== FORMAT) return refuse(unreadable);
    if (data.version !== 1) return refuse('this chart file comes from another version of cadence.');
    const within = (x, low, high) => typeof x === 'number' && x >= low && x <= high;
    const times = (list, most) => Array.isArray(list) && list.length <= most && list.every((t, i) => within(t, 0, LONGEST) && (!i || t > list[i - 1]));
    const row = (r) => Array.isArray(r) && r.length === 5 && within(r[0], 0, LONGEST) && Number.isInteger(r[1]) && within(r[1], 0, 3)
      && within(r[2], 0, 60) && Number.isInteger(r[3]) && within(r[3], 0, 1e6) && Number.isInteger(r[4]) && within(r[4], 0, 1e6);
    const sound = within(data.bpm, 30, 330) && Number.isInteger(data.downbeat) && within(data.downbeat, 0, 3)
      && times(data.beats, 8000) && data.beats.length > 1 && times(data.phrases, 1000)
      && LEVELS.every((level) => Array.isArray(data.charts?.[level]) && data.charts[level].length <= MOST_NOTES && data.charts[level].every(row))
      && typeof data.audio?.hash === 'string' && within(data.audio.duration, 0, LONGEST);
    if (!sound) return refuse(unreadable);
    const mismatch = data.audio.hash !== this.hash.toString(16).padStart(8, '0') || Math.abs(data.audio.duration - this.duration) > 0.5;
    if (mismatch && !force) return refuse('this chart was made for a different audio file.', { mismatch });
    let dropped = 0;
    const charts = Object.fromEntries(LEVELS.map((level) => {
      const rows = data.charts[level].filter(([time]) => time < this.duration);
      dropped += data.charts[level].length - rows.length;
      return [level, this.adopt(rows.map(([time, lane, duration, chord, glide]) => ({ time, lane, duration, chord, glide })))];
    }));
    this.commit({
      meta: cleanMeta(data.meta, this.meta),
      bpm: data.bpm,
      downbeat: data.downbeat,
      beats: data.beats.filter((t) => t <= this.duration),
      phrases: data.phrases.filter((t) => t <= this.duration),
      charts,
    });
    return { ok: true, mismatch, dropped, reason: '' };
  }
}

export const createProject = (given) => new Project(given);
