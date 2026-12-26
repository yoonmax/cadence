const KEY = 'cadence.v1';
const CHARTS = 2;

export const FARTHEST = 300;  // largest timing adjustment, in milliseconds
const HABIT = 60;

export const DEFAULTS = {
  music: 0.8,
  notes: 1,
  effects: 0.7,
  offset: 0,
  habit: 0,
  speed: 1,
  quality: 'auto',
  reduced: null,
  keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
};

export class Store {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    let saved = {};
    try {
      saved = JSON.parse(storage?.getItem(KEY)) || {};
    } catch {
      saved = {};
    }
    this.settings = { ...DEFAULTS, ...saved.settings };
    if (!Array.isArray(this.settings.keys) || this.settings.keys.length !== 4) this.settings.keys = [...DEFAULTS.keys];
    this.best = saved.best || {};
    this.earlier = saved.earlier;
    if (saved.best && saved.charts !== CHARTS) this.retire();
    this.introduced = Boolean(saved.introduced);
    this.last = saved.last || { song: 'i-got-rhythm', level: 'normal' };
  }

  save() {
    try {
      const { settings, best, earlier, introduced, last } = this;
      this.storage?.setItem(KEY, JSON.stringify({ charts: CHARTS, settings, best, earlier, introduced, last }));
    } catch {
      // Private browsing may refuse storage; the game stays playable without it.
    }
  }

  // How late the sound arrives. Picture and judging both follow it.
  setOffset(ms) {
    this.settings.offset = Math.round(Math.min(FARTHEST, Math.max(-FARTHEST, ms)));
    this.settings.habit = 0;
  }

  // A player who runs a little early or late is only judged differently: were the picture to
  // move too, they would follow it and be just as late again. More than that is late sound.
  correct(ms) {
    const habit = this.settings.habit + ms;
    if (Math.abs(habit) <= HABIT) this.settings.habit = habit;
    else this.setOffset(this.settings.offset + habit);
  }

  // Normal and hard were rewritten, so their old scores no longer compare. They are set
  // aside rather than erased; easy scores still stand.
  retire() {
    this.earlier = this.best;
    this.best = Object.fromEntries(Object.entries(this.best).filter(([, levels]) => levels.easy).map(([song, { easy }]) => [song, { easy }]));
  }

  bestFor(song, level) {
    return this.best[song]?.[level] || null;
  }

  // Records a finished performance. Returns true when it is a new best.
  record(song, level, { score, accuracy, rank, maxCombo, fullCombo }) {
    const previous = this.bestFor(song, level);
    if (previous && previous.score >= score) return false;
    this.best[song] = { ...this.best[song], [level]: { score, accuracy, rank, maxCombo, fullCombo } };
    this.save();
    return true;
  }
}

function safeStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}
