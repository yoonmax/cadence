// Critically tunable springs integrated exactly, so motion looks the same at any frame rate
// and can be retargeted mid-flight without queues or jumps.

export class Spring {
  constructor(value = 0, { frequency = 3, damping = 1 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.frequency = frequency;
    this.damping = damping;
  }

  to(target) {
    this.target = target;
    return this;
  }

  snap(value) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    return this;
  }

  tune(frequency, damping = this.damping) {
    this.frequency = frequency;
    this.damping = damping;
    return this;
  }

  step(dt) {
    const w = this.frequency * 2 * Math.PI;
    const z = this.damping;
    const x = this.value - this.target;
    const v = this.velocity;
    if (z < 0.999) {
      const wd = w * Math.sqrt(1 - z * z);
      const e = Math.exp(-z * w * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      const b = (v + z * w * x) / wd;
      this.value = this.target + e * (x * c + b * s);
      this.velocity = e * (v * c - (w * w * x + z * w * v) / wd * s);
    } else {
      const e = Math.exp(-w * dt);
      const b = v + w * x;
      this.value = this.target + (x + b * dt) * e;
      this.velocity = (v - w * b * dt) * e;
    }
    return this.value;
  }
}

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeOut = (t) => 1 - (1 - t) ** 3;
