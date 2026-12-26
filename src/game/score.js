// Scoring rules, documented for players in the README.
//   Each note is worth the same. perfect 100%, great 80%, good 50%, miss 0%.
//   For sustained notes, 70% rides on the press and 30% on how long it is held.
//   A press in the wrong lane while a note is due counts as half a missed note.
//   Score = 900,000 x accuracy + 100,000 x (longest combo / notes).

export const WORTH = { perfect: 1, great: 0.8, good: 0.5, miss: 0 };
export const RANKS = [
  ['S', 0.95],
  ['A', 0.88],
  ['B', 0.75],
  ['C', 0],
];
const PRESS_SHARE = 0.7;
const SLIP_COST = 0.5;

export function rankFor(accuracy) {
  return RANKS.find(([, floor]) => accuracy >= floor)[0];
}

export class Score {
  constructor(total) {
    this.total = total;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.combo = 0;
    this.maxCombo = 0;
    this.slips = 0;
    this.earned = 0;
    this.judged = 0;
    this.offsets = 0;
    this.hits = 0;
    this.pending = 0;
    this.graded = new Map();
  }

  apply(event) {
    if (event.type === 'hit') {
      const worth = WORTH[event.grade];
      this.counts[event.grade] += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.judged += 1;
      this.earned += worth * (event.note.duration ? PRESS_SHARE : 1);
      this.hits += 1;
      this.offsets += event.delta;
      if (event.note.duration) this.pending += worth * (1 - PRESS_SHARE);
      this.graded.set(event.index, worth);
    } else if (event.type === 'holdEnd') {
      const share = this.graded.get(event.index) * (1 - PRESS_SHARE);
      this.pending -= share;
      this.earned += share * event.held;
      if (event.held < 0.5) this.combo = 0;
    } else if (event.type === 'miss') {
      this.counts.miss += 1;
      this.judged += 1;
      this.combo = 0;
    } else if (event.type === 'stray' && event.slip) {
      this.slips += 1;
      this.combo = 0;
    }
  }

  // Accuracy over what has been played so far; a hold in progress is not yet a loss.
  get accuracy() {
    const played = this.judged + this.slips * SLIP_COST;
    return played ? Math.max(0, (this.earned + this.pending) / played) : 1;
  }

  get value() {
    const pace = this.total + this.slips * SLIP_COST;
    return Math.round(900000 * (this.earned / pace) + 100000 * (this.maxCombo / this.total));
  }

  summary() {
    const accuracy = this.accuracy;
    return {
      score: this.value,
      accuracy,
      rank: rankFor(accuracy),
      maxCombo: this.maxCombo,
      total: this.total,
      counts: { ...this.counts },
      slips: this.slips,
      fullCombo: this.counts.miss === 0 && this.maxCombo === this.total,
      meanOffset: this.hits ? this.offsets / this.hits : 0,
    };
  }
}

// Survival: light that mistakes drain and clean playing slowly restores. Kept in thousandths
// so that ten misses are exactly ten misses.
export const HEALTH = { full: 1000, perfect: 8, great: 4, good: 0, miss: -100, slip: -50, dropped: -50 };

export class Health {
  constructor() {
    this.units = HEALTH.full;
  }

  apply(event) {
    let change = 0;
    if (event.type === 'hit') change = HEALTH[event.grade];
    else if (event.type === 'miss') change = HEALTH.miss;
    else if (event.type === 'stray' && event.slip) change = HEALTH.slip;
    else if (event.type === 'holdEnd' && event.held < 0.5) change = HEALTH.dropped;
    this.units = Math.min(Math.max(this.units + change, 0), HEALTH.full);
  }

  get value() {
    return this.units / HEALTH.full;
  }

  get fallen() {
    return this.units === 0;
  }
}

// Counts one event unless the run has already ended. Live play and replays both come through
// here, so they can never disagree about where a run stopped.
export function tally(score, health, event) {
  if (health?.fallen) return false;
  score.apply(event);
  health?.apply(event);
  return true;
}

export function summarise(score, health) {
  const summary = score.summary();
  return health ? { ...summary, fell: health.fallen, health: health.value } : summary;
}
