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
    Object.assign(this, { centerX, pitch, top, bottom });
    this.rim = (1 - ring / (bottom - top)) ** (1 / RISE);
  }

  at(lane, u, out = this.out) {
    const rise = u < 1 ? Math.max(u, 0) ** RISE : 1 + (u - 1) * RISE;
    out.x = this.centerX + this.pitch * (lane - 1.5) * mix(FAR, 1, Math.min(rise, 1));
    out.y = mix(this.top, this.bottom, rise);
    return out;
  }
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
