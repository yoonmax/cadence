import { clamp, mix, smooth } from '../motion/spring.js';

// Turns a piece's feature track and the current song time into the few smooth signals the
// picture follows. It only ever reads time; nothing here reaches judging or playback.
//
// track: { rate, length, bass, mid, treble, level, onset, build, energy: Uint8Array, drops: [t], sections: [t] }
export class Feel {
  constructor() {
    this.level = 0;
    this.bass = 0;
    this.mid = 0;
    this.treble = 0;
    this.beat = 0;
    this.onset = 0;
    this.intensity = 0.2;
    this.build = 0;
    this.drop = 0;
    this.act = 0;
    this.progress = 0;
    this.track = null;
    this.duration = 1;
    this.at = 0;
    this.idle = 0;
  }

  setTrack(track, duration = 1) {
    this.track = track;
    this.duration = Math.max(duration, 1);
    // Joining partway must not replay a drop that has already gone by.
    this.at = Infinity;
  }

  read(list, index) {
    const i = Math.floor(index);
    const a = list[clamp(i, 0, list.length - 1)];
    const b = list[clamp(i + 1, 0, list.length - 1)];
    return mix(a, b, index - i) / 255;
  }

  // react 0..1 is the player's setting; cinematic false holds the piece's stage steady.
  update(dt, songTime, { react = 1, cinematic = true, playing = false } = {}) {
    const { track } = this;
    const rise = 1 - Math.exp(-dt * 26);
    const fall = 1 - Math.exp(-dt * 5.5);
    const slow = 1 - Math.exp(-dt * 0.9);
    const follow = (name, goal) => { this[name] += (goal - this[name]) * (goal > this[name] ? rise : fall); };
    if (track && playing && songTime > -0.5) {
      const at = songTime * track.rate;
      for (const name of ['level', 'bass', 'mid', 'treble']) follow(name, this.read(track[name], at) * react);
      const hit = this.read(track.onset, at) * react;
      this.onset = Math.max(this.onset * Math.exp(-dt * 9), hit);
      // A beat is a clear onset with weight in the bass; both fade before the next.
      this.beat = Math.max(this.beat * Math.exp(-dt * 6), hit * smooth(clamp(this.read(track.bass, at) * 1.4)));
      this.intensity += ((cinematic ? this.read(track.energy, at) : 0.45) - this.intensity) * slow;
      this.build += ((cinematic ? this.read(track.build, at) * react : 0) - this.build) * (1 - Math.exp(-dt * 4));
      this.drop *= Math.exp(-dt * 0.75);
      if (cinematic) for (const t of track.drops) if (t > this.at && t <= songTime && songTime - t < 0.2) this.drop = react;
      this.at = songTime;
      this.progress = clamp(songTime / this.duration);
      const act = this.progress < 0.18 ? this.progress / 0.18 : this.progress < 0.9 ? 1 + smooth(clamp((this.intensity - 0.35) / 0.4)) : 2 + (this.progress - 0.9) / 0.1;
      this.act += ((cinematic ? act : 1) - this.act) * slow;
    } else {
      // At rest the picture breathes slowly by itself.
      this.idle += dt;
      const breath = 0.5 + 0.5 * Math.sin(this.idle * 0.55);
      follow('level', 0.16 + 0.08 * breath);
      follow('bass', 0.12 + 0.1 * breath);
      follow('mid', 0.14 + 0.08 * Math.sin(this.idle * 0.37) ** 2);
      follow('treble', 0.1 + 0.08 * Math.sin(this.idle * 0.71) ** 2);
      this.onset *= Math.exp(-dt * 6);
      this.beat *= Math.exp(-dt * 6);
      this.intensity += (0.3 - this.intensity) * slow;
      this.build *= Math.exp(-dt * 2);
      this.drop *= Math.exp(-dt);
      this.act += (1 - this.act) * slow;
      this.at = -1;
    }
  }
}
