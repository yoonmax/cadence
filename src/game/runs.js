// Playing on from one piece to the next: curated sets, an endless order, and what a run adds up
// to. Each piece is scored as usual; only the run's own totals are kept here.

export const RECENT_GAP = 8;
const CLIMB = 0.4;    // stars the endless order rises with each piece

// `seconds` is the music alone, which the test holds to the library.
const set = (id, name, line, seconds, songs) => ({ id, name, line, seconds, songs });

export const MARATHONS = [
  set('first-light', 'first light', 'four unhurried pieces, about 8 minutes', 462,
    ['gymnopedie', 'prelude-in-c', 'canon-in-d', 'clair-de-lune']),
  set('after-dark', 'after dark', 'four pieces for the small hours, about 8 minutes', 509,
    ['nocturne', 'moonlight', 'raindrop-prelude', 'nocturne-c-sharp-minor']),
  set('ballroom', 'the ballroom', 'four dances, about 9 minutes', 526,
    ['blue-danube', 'waltz-c-sharp-minor', 'la-cumparsita', 'can-can']),
  set('jazz-age', 'the jazz age', 'six songs from between the wars, about 10 minutes', 583,
    ['i-got-rhythm', 'aint-she-sweet', 'mack-the-knife', 'stardust', 'entertainer', 'maple-leaf-rag']),
  set('midwinter', 'midwinter', 'four pieces for the cold months, about 7 minutes', 438,
    ['auld-lang-syne', 'amazing-grace', 'carol-of-the-bells', 'winter']),
  set('virtuoso', 'fireworks', 'four fast pieces, about 8 minutes', 459,
    ['flight-of-the-bumblebee', 'la-campanella', 'william-tell', 'revolutionary-etude']),
];

export const marathonFor = (id) => MARATHONS.find((m) => m.id === id) ?? null;

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// An order without end: nothing comes back within the last eight, and the difficulty climbs
// gently from the easiest pieces offered. The same seed gives the same order.
export class Endless {
  constructor(songs, { level = 'normal', seed = Date.now() } = {}) {
    this.songs = [...songs].sort((a, b) => (a.id < b.id ? -1 : 1));
    this.level = level;
    this.random = seeded(seed);
    this.recent = [];
    this.count = 0;
  }

  next() {
    const { songs, recent } = this;
    if (!songs.length) return null;
    const stars = (song) => song.stars?.[this.level] ?? 1;
    let low = Infinity;
    let high = -Infinity;
    for (const song of songs) {
      low = Math.min(low, stars(song));
      high = Math.max(high, stars(song));
    }
    const goal = Math.min(high, low + this.count * CLIMB);
    const pool = songs.filter((song) => !recent.includes(song.id));
    const nearest = Math.min(...pool.map((song) => Math.abs(stars(song) - goal)));
    const near = pool.filter((song) => Math.abs(stars(song) - goal) <= Math.max(nearest, 1));
    const pick = near[Math.floor(this.random() * near.length)];
    recent.push(pick.id);
    // With few pieces to hand, hold back all but one.
    while (recent.length > Math.min(RECENT_GAP, songs.length - 1)) recent.shift();
    this.count += 1;
    return pick;
  }
}

// One marathon or endless run as it goes.
export class Run {
  constructor({ kind, id = null, level }) {
    this.kind = kind;
    this.set = kind === 'marathon' ? marathonFor(id) : null;
    if (kind === 'marathon' && !this.set) throw new Error('no such marathon');
    this.id = this.set?.id ?? null;
    this.level = level;
    this.pieces = [];
  }

  add(entry, summary, seconds = entry.duration ?? 0) {
    this.pieces.push({ song: entry.id, summary, seconds });
    return this.totals;
  }

  // The next piece of a marathon, or null when the set is finished.
  get next() {
    return this.set?.songs[this.pieces.length] ?? null;
  }

  get done() {
    return Boolean(this.set) && this.pieces.length >= this.set.songs.length;
  }

  // Accuracy weighs every note alike, so a long piece counts for more than a short one.
  get totals() {
    const totals = { pieces: this.pieces.length, score: 0, accuracy: 1, maxCombo: 0, fullCombos: 0, seconds: 0, notes: 0, counts: { perfect: 0, great: 0, good: 0, miss: 0 } };
    let weighed = 0;
    for (const { summary, seconds } of this.pieces) {
      totals.score += summary.score;
      totals.seconds += seconds;
      totals.maxCombo = Math.max(totals.maxCombo, summary.maxCombo);
      if (summary.fullCombo) totals.fullCombos += 1;
      totals.notes += summary.total;
      weighed += summary.accuracy * summary.total;
      for (const grade of Object.keys(totals.counts)) totals.counts[grade] += summary.counts[grade];
    }
    if (totals.notes) totals.accuracy = weighed / totals.notes;
    return totals;
  }
}

export function bestRun(store, kind, id, level) {
  return (kind === 'marathon' ? store.runs.marathon?.[id]?.[level] : store.runs.endless?.[level]) ?? null;
}

// Keeps the run if it is the best of its kind: `store.runs.marathon[set][level]` for a finished
// set, `store.runs.endless[level]` for any endless run. Returns whether it was kept.
export function recordRun(store, run, date = Date.now()) {
  const { kind, id, level } = run;
  if (kind === 'marathon' ? !run.done : !run.pieces.length) return false;
  const { score, accuracy, pieces, maxCombo, fullCombos, seconds } = run.totals;
  const before = bestRun(store, kind, id, level);
  if (before && before.score >= score) return false;
  const kept = { score, accuracy, pieces, maxCombo, fullCombos, seconds: Math.round(seconds), date };
  if (kind === 'marathon') store.runs.marathon = { ...store.runs.marathon, [id]: { ...store.runs.marathon?.[id], [level]: kept } };
  else store.runs.endless = { ...store.runs.endless, [level]: kept };
  store.save();
  return true;
}
