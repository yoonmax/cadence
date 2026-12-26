// A performance kept as the presses that made it. Every judged time is rounded once, to a tenth
// of a millisecond, and the same number goes to the judge and into the log, so feeding the log
// back to a fresh judge gives the same performance exactly.
//
// Entries are [kind, lane, ticks]. `tick` marks a moment where time passing alone decided
// something (a miss, a hold running out). For `end`, the lane says why the run ended.

import { cleanLook } from '../look/registry.js';
import { Judge } from './judge.js';
import { MODES, RULES, modeFor } from './modes.js';
import { Health, RANKS, Score, summarise, tally } from './score.js';
import { LEVELS } from './song.js';

export const PRESS = 0;
export const RELEASE = 1;
export const SUSPEND = 2;
export const TICK = 3;
export const END = 4;
export const REASONS = ['finished', 'fell', 'stopped'];
export const TICKS = 1e4;
export const LENIENCY = { easy: 1.35, normal: 1.15, hard: 1 };
export const DUEL = 'https://play-cadence.vercel.app/#duel=';

const FORMAT = 1;
const MAGIC = [0x63, 0x64];
const LINK_LIMIT = 32 * 1024;
const BYTE_LIMIT = 256 * 1024;
const ENTRY_LIMIT = 40000;
const EARLIEST = -120 * TICKS;
const LATEST = 7200 * TICKS;
const CATEGORIES = ['', 'standard', 'precision', 'survival', 'pulse'];
const SHORT = 15;    // high nibble saying the step is too long, or backwards, for two bytes

export class ReplayError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReplayError';
  }
}

export const quantise = (time) => (Math.round(time * TICKS) + 0) / TICKS;

// The one place a level, a mode and a practice speed become judging windows. The windows are
// real time, so a slowed piece gets proportionally less of the song in each.
export function judgeFor(notes, level, mode, rate = 1, range = {}) {
  return new Judge(notes, { leniency: LENIENCY[level] * mode.windows * rate, ...range });
}

export function judgeEntry(judge, kind, lane, time) {
  if (kind === PRESS) return judge.press(lane, time);
  if (kind === RELEASE) return judge.release(lane, time);
  if (kind === SUSPEND) return judge.suspend(time);
  return judge.advance(time);
}

export class Recorder {
  constructor() {
    this.entries = [];
    this.ended = false;
  }

  add(kind, lane, time) {
    if (!this.ended) this.entries.push([kind, lane, Math.round(time * TICKS) + 0]);
  }

  press(lane, time) {
    this.add(PRESS, lane, time);
  }

  release(lane, time) {
    this.add(RELEASE, lane, time);
  }

  suspend(time) {
    this.add(SUSPEND, 0, time);
  }

  tick(time) {
    this.add(TICK, 0, time);
  }

  end(time, reason) {
    this.add(END, REASONS.indexOf(reason), time);
    this.ended = true;
  }

  // The recording as it stands. One still being made reads as stopped where it is.
  replay(meta) {
    const entries = this.entries.slice();
    if (!this.ended) entries.push([END, REASONS.indexOf('stopped'), entries.length ? entries[entries.length - 1][2] : 0]);
    return { format: FORMAT, rules: RULES, ...meta, entries };
  }
}

// FNV-1a over what judging depends on. Takes unpacked notes or the packed rows of a song file.
export function fingerprint(notes) {
  let hash = 0x811c9dc5;
  const mix = (word) => {
    for (let shift = 0; shift < 32; shift += 8) hash = Math.imul(hash ^ ((word >>> shift) & 255), 0x01000193);
  };
  for (const note of notes) {
    const packed = Array.isArray(note);
    mix(Math.round((packed ? note[0] : note.time) * TICKS));
    mix(packed ? note[1] : note.lane);
    mix(Math.round((packed ? note[3] : note.duration) * TICKS));
  }
  return hash >>> 0;
}

// Where a piece's scores live. An imported chart can be edited, so its key carries the chart
// itself: pass an entry that has `charts`, or `fingerprints` per level.
export function scoreKey(entry, level) {
  if (entry.shelf !== 'yours' && !entry.id.startsWith('my-')) return entry.id;
  const notes = entry.charts?.[level]?.notes;
  const print = notes ? fingerprint(notes) : entry.fingerprints?.[level] ?? entry.v ?? 0;
  return `${entry.id}~${print.toString(16)}`;
}

export function matches(replay, notes) {
  return replay.rules === RULES && replay.fingerprint === fingerprint(notes);
}

export const reasonOf = (replay) => REASONS[replay.entries[replay.entries.length - 1]?.[1]] ?? 'stopped';

// Plays a recording through a fresh judge, without sound or clock.
export function simulate(replay, notes, { level = replay.level, mode = modeFor(replay.mode) } = {}) {
  if (replay.rules !== RULES) throw new ReplayError('this replay was made with other scoring rules');
  if (replay.fingerprint !== fingerprint(notes)) throw new ReplayError('this replay was made for a different version of the chart');
  const judge = judgeFor(notes, level, mode);
  const score = new Score(notes.length);
  const health = mode.health ? new Health() : null;
  const events = [];
  let reason = 'stopped';
  for (const [kind, lane, ticks] of replay.entries) {
    const time = ticks / TICKS;
    if (kind === END) reason = REASONS[lane];
    // Only a finished run moved the judge on as it ended.
    if (kind === END && reason !== 'finished') break;
    const found = judgeEntry(judge, kind, lane, time);
    if (health && found.length > 1) judge.order(found, time);
    for (const event of found) {
      if (!tally(score, health, event)) break;
      event.at = time;
      events.push(event);
    }
    if (kind === END) break;
  }
  return { summary: summarise(score, health), events, reason, judged: score.judged };
}

export function encode(replay) {
  const out = [...MAGIC, FORMAT];
  const byte = (value) => out.push(value & 255);
  const number = (value) => {
    let rest = value;
    while (rest >= 128) {
      byte((rest % 128) | 128);
      rest = Math.floor(rest / 128);
    }
    byte(rest);
  };
  const real = (value) => {
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, value, true);
    out.push(...bytes);
  };
  const text = (value) => {
    const bytes = new TextEncoder().encode(value);
    number(bytes.length);
    out.push(...bytes);
  };
  const { summary, entries } = replay;
  if (entries.length > ENTRY_LIMIT) throw new ReplayError('this run is too long to keep');
  number(replay.rules);
  text(replay.song);
  byte(LEVELS.indexOf(replay.level));
  text(replay.mode);
  text(replay.category ?? '');
  for (let shift = 0; shift < 32; shift += 8) byte(replay.fingerprint >>> shift);
  number(Math.floor(replay.date));
  text(replay.look ? JSON.stringify(cleanLook(replay.look)) : '');
  number(summary.score);
  real(summary.accuracy);
  byte(RANKS.findIndex(([name]) => name === summary.rank));
  const { counts } = summary;
  for (const value of [summary.maxCombo, summary.total, counts.perfect, counts.great, counts.good, counts.miss, summary.slips]) number(value);
  const survived = summary.health !== undefined;
  byte((summary.fullCombo ? 1 : 0) | (survived ? 2 : 0) | (summary.fell ? 4 : 0));
  real(summary.meanOffset);
  if (survived) number(Math.round(summary.health * 1000));
  number(entries.length);
  let previous = 0;
  for (const [kind, lane, ticks] of entries) {
    // press 0-3, release 4-7, suspend 8, tick 9, end 10-12
    const symbol = kind === PRESS ? lane : kind === RELEASE ? 4 + lane : kind === SUSPEND ? 8 : kind === TICK ? 9 : 10 + lane;
    const step = ticks - previous;
    previous = ticks;
    if (step >= 0 && step < SHORT * 256) {
      byte(((step >> 8) << 4) | symbol);
      byte(step);
    } else {
      byte((SHORT << 4) | symbol);
      number(step >= 0 ? step * 2 : -step * 2 - 1);
    }
  }
  const sum = checksum(out, out.length);
  for (let shift = 0; shift < 32; shift += 8) byte(sum >>> shift);
  return Uint8Array.from(out);
}

function checksum(bytes, length) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < length; i += 1) hash = Math.imul(hash ^ bytes[i], 0x01000193);
  return hash >>> 0;
}

const damaged = () => new ReplayError('this replay is damaged or incomplete');

// Reads bytes that may have come from anywhere: every length and value is checked.
export function decode(bytes) {
  try {
    return read(bytes);
  } catch (error) {
    throw error instanceof ReplayError ? error : damaged();
  }
}

function read(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8 || bytes.length > BYTE_LIMIT) throw damaged();
  const end = bytes.length - 4;
  let at = 0;
  const need = (ok) => {
    if (!ok) throw damaged();
  };
  const byte = () => {
    need(at < end);
    at += 1;
    return bytes[at - 1];
  };
  const number = (most = Number.MAX_SAFE_INTEGER) => {
    let value = 0;
    let scale = 1;
    for (let i = 0; i < 8; i += 1) {
      const next = byte();
      value += (next & 127) * scale;
      if (next < 128) {
        need(value <= most);
        return value;
      }
      scale *= 128;
    }
    throw damaged();
  };
  const real = (low, high) => {
    need(at + 8 <= end);
    const value = new DataView(bytes.buffer, bytes.byteOffset + at, 8).getFloat64(0, true);
    at += 8;
    need(value >= low && value <= high);
    return value;
  };
  const text = (most) => {
    const length = number(most);
    need(at + length <= end);
    at += length;
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(at - length, at));
  };

  need(byte() === MAGIC[0] && byte() === MAGIC[1]);
  if (byte() !== FORMAT) throw new ReplayError('this replay comes from another version of cadence.');
  let sum = 0;
  for (let i = 3; i >= 0; i -= 1) sum = (sum * 256 + bytes[end + i]) >>> 0;
  need(sum === checksum(bytes, end));

  const rules = number(1e6);
  const song = text(80);
  need(/^[a-z0-9-]+$/.test(song));
  const level = LEVELS[byte()];
  const mode = text(24);
  const category = text(24);
  need(level && MODES.some((m) => m.id === mode) && CATEGORIES.includes(category));
  let print = 0;
  for (let shift = 0; shift < 32; shift += 8) print = (print | (byte() << shift)) >>> 0;
  const date = number();
  const worn = text(1024);
  const look = worn ? JSON.parse(worn) : null;
  need(!worn || (look !== null && typeof look === 'object'));
  const score = number(1e6);
  const accuracy = real(0, 1);
  const rank = RANKS[byte()]?.[0];
  need(rank);
  const [maxCombo, total, perfect, great, good, miss, slips] = Array.from({ length: 7 }, () => number(ENTRY_LIMIT));
  const flags = byte();
  need(flags < 8);
  const meanOffset = real(-10, 10);
  const summary = { score, accuracy, rank, maxCombo, total, counts: { perfect, great, good, miss }, slips, fullCombo: Boolean(flags & 1), meanOffset };
  if (flags & 2) Object.assign(summary, { fell: Boolean(flags & 4), health: number(1000) / 1000 });

  const length = number(ENTRY_LIMIT);
  need(length > 0 && length <= (end - at) / 2);
  const entries = new Array(length);
  let ticks = 0;
  for (let i = 0; i < length; i += 1) {
    const head = byte();
    const symbol = head & 15;
    const high = head >> 4;
    if (high < SHORT) ticks += high * 256 + byte();
    else {
      const step = number(2 * (LATEST - EARLIEST));
      ticks += step % 2 ? -(step + 1) / 2 : step / 2;
    }
    need(ticks >= EARLIEST && ticks <= LATEST && symbol <= 12);
    // Exactly one end, and it comes last.
    need(symbol >= 10 === (i === length - 1));
    if (symbol < 4) entries[i] = [PRESS, symbol, ticks];
    else if (symbol < 8) entries[i] = [RELEASE, symbol - 4, ticks];
    else if (symbol === 8) entries[i] = [SUSPEND, 0, ticks];
    else if (symbol === 9) entries[i] = [TICK, 0, ticks];
    else entries[i] = [END, symbol - 10, ticks];
  }
  need(at === end);
  return {
    format: FORMAT, rules, song, level, mode, category: category || null, fingerprint: print, date, summary, look: look && cleanLook(look), entries,
  };
}

export function toLink(replay) {
  const bytes = encode(replay);
  let raw = '';
  for (const value of bytes) raw += String.fromCharCode(value);
  const link = DUEL + btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (link.length > LINK_LIMIT) throw new ReplayError('this run is too long to share as a link');
  return link;
}

// The address is untrusted. The summary it carries is a claim: show what `simulate` finds.
export function fromLink(hash, { songs = [] } = {}) {
  const unreadable = 'this challenge link could not be read';
  if (typeof hash !== 'string' || hash.length > LINK_LIMIT) throw new ReplayError(unreadable);
  const data = /(?:^|#)duel=([A-Za-z0-9_-]+)$/.exec(hash)?.[1];
  if (!data) throw new ReplayError(unreadable);
  let bytes;
  try {
    const raw = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
    bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  } catch {
    throw new ReplayError(unreadable);
  }
  const replay = decode(bytes);
  if (replay.rules !== RULES) throw new ReplayError('this challenge was made with other scoring rules');
  if (!songs.some((song) => song.id === replay.song)) throw new ReplayError('this challenge is for a piece that is not here');
  if (!replay.category || reasonOf(replay) === 'stopped') throw new ReplayError('this link does not hold a finished performance');
  return replay;
}

const GRADES = ['perfect', 'great', 'good', 'miss'];
const RECENT = 4;

// A recorded performance to play beside: where it stood at any moment of the song. Everything
// is worked out up front so that asking costs no memory.
export class Ghost {
  constructor(replay, notes, options) {
    const { events, summary } = simulate(replay, notes, options);
    this.summary = summary;
    const running = new Score(notes.length);
    const seen = events.filter((e) => e.type === 'hit' || e.type === 'miss').length;
    this.times = new Float64Array(events.length);
    this.scores = new Int32Array(events.length);
    this.accuracies = new Float64Array(events.length);
    this.combos = new Int32Array(events.length);
    this.playedTimes = new Float64Array(seen);
    this.playedLanes = new Uint8Array(seen);
    this.playedGrades = new Uint8Array(seen);
    // A resume steps back in time; the ghost never does.
    let high = -Infinity;
    let played = 0;
    events.forEach((event, i) => {
      running.apply(event);
      high = Math.max(high, event.at);
      this.times[i] = high;
      this.scores[i] = running.value;
      this.accuracies[i] = running.accuracy;
      this.combos[i] = running.combo;
      if (event.type !== 'hit' && event.type !== 'miss') return;
      this.playedTimes[played] = high;
      this.playedLanes[played] = event.note.lane;
      this.playedGrades[played] = GRADES.indexOf(event.grade ?? 'miss');
      played += 1;
    });
    this.recent = Array.from({ length: RECENT }, () => ({ lane: 0, time: 0, grade: 'perfect' }));
    this.at(-Infinity);
  }

  // Sets score, accuracy, combo and the last `count` notes in `recent`, oldest first.
  at(time) {
    const i = upTo(this.times, time) - 1;
    this.score = i < 0 ? 0 : this.scores[i];
    this.accuracy = i < 0 ? 1 : this.accuracies[i];
    this.combo = i < 0 ? 0 : this.combos[i];
    const played = upTo(this.playedTimes, time);
    this.count = Math.min(played, RECENT);
    for (let k = 0; k < this.count; k += 1) {
      const from = played - this.count + k;
      const slot = this.recent[k];
      slot.lane = this.playedLanes[from];
      slot.time = this.playedTimes[from];
      slot.grade = GRADES[this.playedGrades[from]];
    }
    return this;
  }
}

// How many of the ascending `times` are no later than `time`.
function upTo(times, time) {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (times[mid] <= time) low = mid + 1;
    else high = mid;
  }
  return low;
}
