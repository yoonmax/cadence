import { clamp, mix, smooth } from '../motion/spring.js';

// Four strings fan out of the distance, bow outward like the strings of a lyre, and
// arrive exactly above their keys. `lane` may be fractional, so a line can cross between them.
export class Paths {
  constructor() {
    this.sway = 0;
    this.out = { x: 0, y: 0 };
  }

  layout({ centerX, pitch, top, bottom }) {
    Object.assign(this, { centerX, pitch, top, bottom });
  }

  at(lane, u, out = this.out) {
    const l = lane - 1.5;
    const s = Math.sin(Math.PI * clamp(u));
    const spread = mix(0.34, 1, smooth(clamp(u * 1.04)));
    const bow = 0.30 * l * s * s;
    const lean = this.sway * s * (1 - 0.35 * u);
    out.x = this.centerX + this.pitch * (l * spread + bow + lean);
    const rise = u < 1 ? u ** 1.32 : 1 + (u - 1) * 1.32;
    out.y = mix(this.top, this.bottom, rise);
    return out;
  }
}

// The line the melody draws through the keys, as a smooth function of time.
export class MelodyLine {
  constructor(notes) {
    this.stops = [];
    for (const note of notes) {
      const last = this.stops.at(-1);
      if (last && note.time - last.time < 0.01) last.lane = Math.max(last.lane, note.lane);
      else this.stops.push({ time: note.time, lane: note.lane, rest: note.time + note.duration, glide: note.glide });
    }
    this.cursor = 0;
  }

  // Index of the last stop at or before `time`; time mostly moves forward, so walk.
  seek(time) {
    let i = clamp(this.cursor, 0, this.stops.length - 1);
    while (i > 0 && this.stops[i].time > time) i -= 1;
    while (i + 1 < this.stops.length && this.stops[i + 1].time <= time) i += 1;
    return i;
  }

  sample(time, i) {
    const a = this.stops[i];
    const b = this.stops[i + 1];
    if (!b || time <= a.time) return a.lane;
    const from = Math.min(Math.max(a.time, a.rest), b.time - 0.05);
    if (time <= from) return a.lane;
    return mix(a.lane, b.lane, smooth(clamp((time - from) / (b.time - from))));
  }
}
