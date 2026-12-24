// Three tiers of decoration. Timing never depends on any of this.
export const TIERS = {
  high: { ratio: 2, strands: 26, waves: 5, particles: 1, steps: 34 },
  balanced: { ratio: 1.5, strands: 16, waves: 4, particles: 0.6, steps: 26 },
  low: { ratio: 1, strands: 9, waves: 2, particles: 0.25, steps: 20 },
};
const ORDER = ['high', 'balanced', 'low'];

export class Quality {
  constructor(settings, onChange) {
    this.settings = settings;
    this.onChange = onChange;
    this.auto = matchMedia('(pointer: coarse)').matches ? 'balanced' : 'high';
    this.slow = 0;
    this.seen = 0;
  }

  get name() {
    return this.settings.quality === 'auto' ? this.auto : this.settings.quality;
  }

  get tier() {
    return TIERS[this.name];
  }

  // Watch real frame intervals and step down when they stay long.
  frame(ms) {
    if (this.settings.quality !== 'auto' || ms > 250) return;
    this.seen += 1;
    if (this.seen < 90) return;
    this.slow = this.slow * 0.985 + (ms > 21 ? 0.015 : 0);
    if (this.slow > 0.35 && this.auto !== 'low') {
      this.auto = ORDER[ORDER.indexOf(this.auto) + 1];
      this.slow = 0;
      this.seen = 0;
      this.onChange();
    }
  }
}
