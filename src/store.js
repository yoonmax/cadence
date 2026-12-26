import { LANE_COLORS, cleanLook } from './look/registry.js';

const KEY = 'cadence.v1';
const BEFORE = 'cadence.before-2';   // the save as the first version left it
const CHARTS = 2;
const VERSION = 2;
const RECENT = 24;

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
  feedback: 0.6,       // sounds that answer play: perfect touches, milestones
  dim: 0.25,           // darkens the environment while playing
  colors: 'cadence',   // lane colors
  still: false,        // a still picture instead of a moving environment
  haptics: true,
  metronome: false,
  hud: { score: false, best: false, time: false, sections: true, words: true, combo: true },
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const object = (value) => (isObject(value) ? value : {});
const names = (value) => (Array.isArray(value) ? value.filter((x) => typeof x === 'string') : []);

// Everything a player keeps between visits. Replays and imported music are larger and live in
// the vault (data/vault.js); this is only text.
export class Store {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    this.read();
  }

  read() {
    const { storage } = this;
    let raw = null;
    let saved = {};
    try {
      raw = storage?.getItem(KEY);
      saved = object(JSON.parse(raw));
    } catch {
      saved = {};
    }
    if (raw && saved.version !== VERSION) this.keep(raw);
    this.settings = { ...DEFAULTS, ...object(saved.settings) };
    if (!Array.isArray(this.settings.keys) || this.settings.keys.length !== 4) this.settings.keys = [...DEFAULTS.keys];
    this.settings.hud = { ...DEFAULTS.hud, ...object(this.settings.hud) };
    if (!LANE_COLORS[this.settings.colors]) this.settings.colors = DEFAULTS.colors;
    this.look = cleanLook(object(saved.look));
    this.presets = Array.isArray(saved.presets) ? saved.presets.filter((p) => p?.name && p.look).map((p) => ({ name: String(p.name).slice(0, 32), look: cleanLook(p.look) })) : [];
    this.best = object(saved.best);
    this.earlier = saved.earlier;
    if (saved.best && saved.charts !== CHARTS) this.retire();
    this.ranks = object(saved.ranks);          // { precision | survival | pulse: { song: { level: result } } }
    this.runs = object(saved.runs);            // best marathons and endless runs
    this.progress = object(saved.progress);    // owned by data/progress.js
    this.favorites = names(saved.favorites);
    this.playlists = Array.isArray(saved.playlists) ? saved.playlists.filter((p) => p?.id && p.name).map((p) => ({ id: String(p.id), name: String(p.name).slice(0, 48), songs: names(p.songs) })) : [];
    this.recent = Array.isArray(saved.recent) ? saved.recent.filter((r) => typeof r?.song === 'string').slice(0, RECENT) : [];
    this.taught = names(saved.taught);         // introductions already seen
    this.introduced = Boolean(saved.introduced);
    this.last = isObject(saved.last) ? saved.last : { song: 'i-got-rhythm', level: 'normal' };
  }

  // Set aside once, before anything newer is written over it.
  keep(raw) {
    try {
      if (!this.storage.getItem(BEFORE)) this.storage.setItem(BEFORE, raw);
    } catch {
      // A full or refused storage must not stop the game from opening.
    }
  }

  pack() {
    const { settings, look, presets, best, earlier, ranks, runs, progress, favorites, playlists, recent, taught, introduced, last } = this;
    return JSON.stringify({
      version: VERSION, charts: CHARTS, settings, look, presets, best, earlier, ranks, runs, progress, favorites, playlists, recent, taught, introduced, last,
    });
  }

  save() {
    try {
      this.storage?.setItem(KEY, this.pack());
      return true;
    } catch {
      // Private browsing may refuse storage; the game stays playable without it.
      return false;
    }
  }

  // Everything here as text, to keep somewhere or carry to another device.
  backup() {
    return JSON.stringify({ cadence: 'save', at: new Date().toISOString(), save: JSON.parse(this.pack()) }, null, 1);
  }

  // Replaces this save with one made by `backup`. Anything else is refused and changes nothing.
  // The page should be reloaded afterwards.
  restore(text) {
    let given;
    try {
      given = JSON.parse(text);
    } catch {
      throw new Error('this file is not a cadence save');
    }
    if (given?.cadence !== 'save' || !isObject(given.save) || !isObject(given.save.settings)) throw new Error('this file is not a cadence save');
    if (given.save.version > VERSION) throw new Error('this save comes from a newer version of cadence');
    if (!this.storage) throw new Error('this browser does not let cadence keep anything');
    const before = this.storage.getItem(KEY);
    try {
      this.storage.setItem(KEY, JSON.stringify(given.save));
      this.read();
    } catch {
      if (before === null) this.storage.removeItem(KEY);
      else this.storage.setItem(KEY, before);
      this.read();
      throw new Error('this save could not be read');
    }
  }

  // Forgets scores and progress, or, with `all`, settings and appearance too.
  forget(all = false) {
    const { settings, look, presets, introduced, taught } = this;
    this.storage?.removeItem(KEY);
    this.read();
    if (!all) Object.assign(this, { settings, look, presets, introduced, taught });
    this.save();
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

  table(category) {
    if (category === 'standard') return this.best;
    this.ranks[category] ||= {};
    return this.ranks[category];
  }

  bestFor(song, level, category = 'standard') {
    return this.table(category)[song]?.[level] || null;
  }

  // Records a finished performance. Returns true when it is a new best.
  record(song, level, { score, accuracy, rank, maxCombo, fullCombo }, category = 'standard') {
    if (!category) return false;
    const previous = this.bestFor(song, level, category);
    if (previous && previous.score >= score) return false;
    const table = this.table(category);
    table[song] = { ...table[song], [level]: { score, accuracy, rank, maxCombo, fullCombo } };
    this.save();
    return true;
  }

  played(song, level, at = Date.now()) {
    this.recent = [{ song, level, at }, ...this.recent.filter((r) => r.song !== song)].slice(0, RECENT);
  }

  // Returns whether the piece is a favorite now.
  favor(song) {
    const had = this.favorites.includes(song);
    this.favorites = had ? this.favorites.filter((id) => id !== song) : [...this.favorites, song];
    this.save();
    return !had;
  }
}

function safeStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}
