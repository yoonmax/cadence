import { clamp, mix } from '../motion/spring.js';

const FAR = 0.76;
const RISE = 1.2;

// Four straight strings in gentle perspective, each ending exactly above its key, so a
// glance at any height is enough to know which key a note belongs to. `lane` may be fractional.
export class Paths {
  constructor() {
    this.out = { x: 0, y: 0 };
  }

  // `ring` is the radius of the contact rings; strings stop at `rim`, where a ring begins.
  layout({ centerX, pitch, top, bottom, ring }) {
    Object.assign(this, { centerX, pitch, top, bottom, length: bottom - top });
    this.rim = (1 - ring / (bottom - top)) ** (1 / RISE);
  }

  at(lane, u, out = this.out) {
    const rise = u < 1 ? Math.max(u, 0) ** RISE : 1 + (u - 1) * RISE;
    out.x = this.centerX + this.pitch * (lane - 1.5) * mix(FAR, 1, Math.min(rise, 1));
    out.y = mix(this.top, this.bottom, rise);
    return out;
  }

  // The lane value part of the way from one lane to another.
  between(from, to, t) {
    return mix(from, to, t);
  }

  // Unit vector of travel along a lane.
  heading(lane, out = this.out) {
    const dx = this.pitch * (lane - 1.5) * (1 - FAR);
    const size = Math.sqrt(dx * dx + this.length * this.length);
    out.x = dx / size;
    out.y = this.length / size;
    return out;
  }

  // Unit vector from a lane toward the next higher one.
  across(lane, out = this.out) {
    out.x = 1;
    out.y = 0;
    return out;
  }
}

const QUARTER = Math.PI / 2;
// Lanes 0 to 3 sit on the diagonals: upper left, lower left, lower right, upper right.
export const laneAngle = (lane) => QUARTER * 1.5 + QUARTER * lane;
const SPREAD = 1.3;

// Pulse: notes are born at the centre and travel out to four targets on a circle. The same
// `at(lane, u)` contract as the strings, so holds, ties and links need no other knowledge.
export class CirclePaths {
  constructor() {
    this.out = { x: 0, y: 0 };
  }

  layout({ centerX, centerY, radius, birth, ring }) {
    Object.assign(this, { centerX, centerY, radius, birth, length: radius - birth });
    this.top = centerY - radius;
    this.bottom = centerY + radius;
    this.rim = (1 - ring / this.length) ** (1 / SPREAD);
  }

  at(lane, u, out = this.out) {
    const rise = u < 1 ? Math.max(u, 0) ** SPREAD : 1 + (u - 1) * SPREAD;
    const angle = laneAngle(lane);
    const r = this.birth + this.length * rise;
    out.x = this.centerX + Math.cos(angle) * r;
    out.y = this.centerY - Math.sin(angle) * r;
    return out;
  }

  // The short way round the centre: the first and last lanes are neighbours here.
  between(from, to, t) {
    let step = to - from;
    if (step > 2) step -= 4;
    else if (step < -2) step += 4;
    return from + step * t;
  }

  heading(lane, out = this.out) {
    const angle = laneAngle(lane);
    out.x = Math.cos(angle);
    out.y = -Math.sin(angle);
    return out;
  }

  across(lane, out = this.out) {
    const angle = laneAngle(lane);
    out.x = -Math.sin(angle);
    out.y = -Math.cos(angle);
    return out;
  }
}

// Which way each note of a glide run leans: toward the lane of the note that follows it, and
// for the last of a run, away from the one before.
export function glideLeans(notes) {
  const lean = new Int8Array(notes.length);
  const last = new Map();
  for (let i = 0; i < notes.length; i += 1) {
    const { glide, lane } = notes[i];
    if (!glide) continue;
    const before = last.get(glide);
    if (before !== undefined) {
      lean[before] = Math.sign(lane - notes[before].lane) || lean[before];
      lean[i] = lean[before];
    }
    last.set(glide, i);
  }
  return lean;
}

// How quickly a link lets go once its first note has been played, in seconds.
const RELEASE = 0.2;
const NEARBY = 2.2;

// The thread of the tune: one link from each note to the next. A link is tied to its two
// notes for its whole life, so nothing slides along the rings when a note is played.
export function linkNotes(notes) {
  const stops = [];
  for (const note of notes) {
    const last = stops.at(-1);
    if (last && note.time - last.time < 0.01) {
      last.lanes.push(note.lane);
      last.rest = Math.max(last.rest, note.time + note.duration);
    } else stops.push({ time: note.time, rest: note.time + note.duration, lanes: [note.lane], glide: note.glide });
  }
  const links = [];
  for (let i = 0; i + 1 < stops.length; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    const gap = b.time - a.rest;
    let pair = null;
    for (const from of a.lanes) for (const to of b.lanes) if (!pair || Math.abs(from - to) < Math.abs(pair[0] - pair[1])) pair = [from, to];
    if (pair[0] === pair[1] || gap <= 0.02 || gap >= NEARBY) continue;
    links.push({
      start: a.rest,
      end: b.time,
      from: pair[0],
      to: pair[1],
      release: Math.min(RELEASE, gap * 0.9),
      weight: (a.glide && a.glide === b.glide ? 1.7 : 1) * clamp((NEARBY - gap) / 0.8),
    });
  }
  return links;
}
