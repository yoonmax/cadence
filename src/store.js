const KEY = 'cadence.v1';

export const DEFAULTS = {
  music: 0.8,
  notes: 1,
  effects: 0.7,
  offset: 0,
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
    this.introduced = Boolean(saved.introduced);
    this.last = saved.last || { song: 'i-got-rhythm', level: 'normal' };
  }

  save() {
    try {
      const { settings, best, introduced, last } = this;
      this.storage?.setItem(KEY, JSON.stringify({ settings, best, introduced, last }));
    } catch {
      // Private browsing may refuse storage; the game stays playable without it.
    }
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
