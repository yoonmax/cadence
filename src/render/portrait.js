import { Spring, clamp } from '../motion/spring.js';
import { RING_POINTS } from './renderer.js';

const TURN = Math.PI * 2;
const N = RING_POINTS;

// Bends a melody into a closed ring. Pitch sets how far each strand swings from the circle,
// and the notes a player lands stay lit, so a finished ring is a record of the performance.
export class Portrait {
  constructor(renderer) {
    this.renderer = renderer;
    this.shape = new Float32Array(N);
    this.goal = new Float32Array(N);
    this.lit = new Float32Array(N);
    this.litGoal = new Float32Array(N);
    this.heat = new Float32Array(N);
    this.moving = 0;
    this.hot = false;
    this.x = new Spring(0, { frequency: 0.85 });
    this.y = new Spring(0, { frequency: 0.85 });
    this.radius = new Spring(100, { frequency: 0.85 });
    this.alpha = new Spring(0, { frequency: 1 });
    this.full = new Spring(1, { frequency: 0.8 });
    this.reveal = new Spring(0, { frequency: 0.55 });
    this.swell = new Spring(0, { frequency: 1.6, damping: 0.7 });
    this.turn = 0;
    this.spin = new Spring(1, { frequency: 0.8 });
    this.springs = [this.x, this.y, this.radius, this.alpha, this.full, this.reveal, this.swell, this.spin];
    this.ring = {};
  }

  place(target, instant) {
    for (const key of ['x', 'y', 'radius', 'alpha']) {
      if (instant) this[key].snap(target[key]);
      else this[key].to(target[key]);
    }
  }

  // contour: [[time 0..1, height 0..1], ...]
  setContour(contour, instant = false) {
    const raw = new Float32Array(N);
    let i = 0;
    for (let k = 0; k < N; k += 1) {
      const t = k / (N - 1);
      while (i + 1 < contour.length && contour[i + 1][0] <= t) i += 1;
      raw[k] = contour[i][1];
    }
    // A periodic Gaussian turns the steps of the tune into one unbroken curve.
    const reach = 13;
    const M = N - 1;
    for (let k = 0; k < N; k += 1) {
      let sum = 0;
      let weight = 0;
      for (let j = -reach * 2; j <= reach * 2; j += 1) {
        const w = Math.exp(-(j * j) / (2 * 6.2 * 6.2));
        sum += raw[(((k % M) + j) % M + M) % M] * w;
        weight += w;
      }
      this.goal[k] = (sum / weight - 0.5) * 2;
    }
    if (instant) this.shape.set(this.goal);
    this.moving = instant ? 0.02 : 1;
  }

  clearLight() {
    this.litGoal.fill(0);
    this.hot = true;
  }

  // Light the stretch of ring that belongs to one played note.
  light(from, to, strength) {
    // The first and last notes own the silence around them, so a full ring closes.
    const a = from < 0.015 ? 0 : Math.floor(clamp(from) * (N - 1));
    const b = to > 0.95 ? N - 1 : Math.max(a + 2, Math.ceil(clamp(to) * (N - 1)));
    for (let k = a; k <= Math.min(b, N - 1); k += 1) {
      this.litGoal[k] = Math.max(this.litGoal[k], strength);
      this.heat[k] = Math.max(this.heat[k], strength);
    }
    // Fade the leading edge so the lit arc never ends in a hard cut.
    for (let j = 1; j < 12 && b + j < N; j += 1) this.litGoal[b + j] = Math.max(this.litGoal[b + j], strength * (1 - j / 12) ** 2);
    this.hot = true;
  }

  update(dt) {
    for (const s of this.springs) s.step(dt);
    this.turn = (this.turn + dt * 0.022 * this.spin.value) % TURN;
    if (!this.moving && !this.hot) return;
    const ease = 1 - Math.exp(-dt * 5.5);
    const warm = 1 - Math.exp(-dt * 9);
    const cool = Math.exp(-dt * 2.2);
    let shift = 0;
    let glow = 0;
    const M = N - 1;
    const d = this.renderer.ringData;
    for (let k = 0; k < N; k += 1) {
      const gap = this.goal[k] - this.shape[k];
      this.shape[k] += gap * ease;
      shift = Math.max(shift, Math.abs(gap));
      const lift = this.litGoal[k] - this.lit[k];
      this.lit[k] += lift * warm;
      this.heat[k] *= cool;
      glow = Math.max(glow, Math.abs(lift), this.heat[k]);
    }
    for (let k = 0; k < N; k += 1) {
      const slope = (this.shape[(k + 1) % M] - this.shape[(k - 1 + M) % M]) / ((2 * TURN) / M);
      for (let side = 0; side < 2; side += 1) {
        const o = (k * 2 + side) * 6;
        d[o] = (k / M) * TURN;
        d[o + 1] = this.shape[k];
        d[o + 2] = slope;
        d[o + 3] = side * 2 - 1;
        d[o + 4] = this.lit[k];
        d[o + 5] = this.heat[k];
      }
    }
    this.renderer.ringDirty = true;
    this.moving = shift > 0.002 ? 1 : 0;
    this.hot = glow > 0.004;
  }

  // `dim` fades the whole ring, for a performance that is running out of light.
  draw(time, tintA, tintB, strands, weight, dim = 1) {
    const ring = this.ring;
    ring.x = this.x.value;
    ring.y = this.y.value;
    ring.radius = this.radius.value;
    ring.alpha = this.alpha.value * dim;
    ring.full = this.full.value;
    ring.reveal = this.reveal.value;
    ring.swell = this.swell.value;
    ring.turn = this.turn;
    ring.time = time;
    ring.tintA = tintA;
    ring.tintB = tintB;
    ring.strands = strands;
    ring.weight = weight;
    this.renderer.drawRing(ring);
  }
}
