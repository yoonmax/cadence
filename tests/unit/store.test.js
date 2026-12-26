import { describe, expect, it } from 'vitest';
import { DEFAULTS, Store } from '../../src/store.js';

const memory = (start = {}) => {
  const kept = new Map(Object.entries(start));
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), kept };
};
const FIRST = JSON.stringify({
  charts: 2, introduced: true, last: { song: 'canon-in-d', level: 'hard' },
  settings: { music: 0.4, offset: 120, habit: -8, keys: ['KeyA', 'KeyS', 'KeyK', 'KeyL'] },
  best: { 'canon-in-d': { hard: { score: 901234, accuracy: 0.97, rank: 'S', maxCombo: 300, fullCombo: false } } },
});

describe('store', () => {
  it('carries a first-version save over untouched and sets a copy aside', () => {
    const storage = memory({ 'cadence.v1': FIRST });
    const store = new Store(storage);
    expect(store.bestFor('canon-in-d', 'hard').score).toBe(901234);
    expect(store.settings).toMatchObject({ music: 0.4, offset: 120, habit: -8, keys: ['KeyA', 'KeyS', 'KeyK', 'KeyL'] });
    store.save();
    expect(storage.kept.get('cadence.before-2')).toBe(FIRST);
    expect(new Store(storage).bestFor('canon-in-d', 'hard').score).toBe(901234);
  });

  it('keeps the first copy when a later save is made', () => {
    const storage = memory({ 'cadence.v1': FIRST });
    new Store(storage).save();
    const again = new Store(storage);
    again.settings.music = 0.1;
    again.save();
    new Store(storage);
    expect(storage.kept.get('cadence.before-2')).toBe(FIRST);
  });

  it('remembers everything it is given', () => {
    const storage = memory();
    const store = new Store(storage);
    store.record('winter', 'easy', { score: 5, accuracy: 1, rank: 'S', maxCombo: 3, fullCombo: true }, 'precision');
    store.favor('winter');
    store.played('winter', 'easy', 7);
    store.playlists.push({ id: 'a', name: 'cold', songs: ['winter'] });
    store.runs.endless = { easy: { score: 9, accuracy: 0.8, pieces: 4 } };
    store.progress.plays = 9;
    store.taught.push('pulse');
    store.save();
    const back = new Store(storage);
    expect(back.bestFor('winter', 'easy', 'precision').score).toBe(5);
    expect(back.bestFor('winter', 'easy')).toBeNull();
    expect([back.favorites, back.recent, back.playlists, back.runs, back.progress, back.taught]).toEqual([
      ['winter'], [{ song: 'winter', level: 'easy', at: 7 }], [{ id: 'a', name: 'cold', songs: ['winter'] }], { endless: { easy: { score: 9, accuracy: 0.8, pieces: 4 } } }, { plays: 9 }, ['pulse'],
    ]);
  });

  it('never records a mode without a category', () => {
    const store = new Store(memory());
    expect(store.record('winter', 'easy', { score: 5 }, null)).toBe(false);
    expect(store.best).toEqual({});
  });

  it.each(['null', '[]', '{', '{"settings":3,"best":[],"look":7,"hud":1,"presets":{},"recent":4}'])('opens over a damaged save: %s', (raw) => {
    const store = new Store(memory({ 'cadence.v1': raw }));
    expect(store.settings.keys).toHaveLength(4);
    expect(store.look.keys).toBe('frosted');
    expect(store.save()).toBe(true);
  });
});

describe('carrying a save elsewhere', () => {
  const shelf = () => {
    const map = new Map();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  };
  const result = { score: 900, accuracy: 0.95, rank: 'A', maxCombo: 40, fullCombo: false };

  it('restores on another device exactly what was backed up', () => {
    const here = new Store(shelf());
    here.settings.speed = 1.25;
    here.record('fur-elise', 'hard', result);
    here.favor('fur-elise');
    const there = new Store(shelf());
    there.restore(here.backup());
    expect(there.bestFor('fur-elise', 'hard')).toEqual(result);
    expect(there.settings.speed).toBe(1.25);
    expect(there.favorites).toEqual(['fur-elise']);
  });

  it('refuses anything else and changes nothing', () => {
    const store = new Store(shelf());
    store.record('fur-elise', 'hard', result);
    for (const text of ['', 'null', '[]', '{}', '{"cadence":"save"}', '{"cadence":"save","save":[]}', '{"cadence":"save","save":{"version":99,"settings":{}}}']) {
      expect(() => store.restore(text)).toThrow(/cadence/);
    }
    expect(store.bestFor('fur-elise', 'hard')).toEqual(result);
  });

  it('leaves out whatever would break the game', () => {
    const store = new Store(shelf());
    const save = {
      version: 2, charts: 2,
      settings: { keys: [1, 2, 3, 4], colors: 'constructor', music: 'x', speed: 99, quality: {}, hud: 'yes', reduced: 'no', offset: 40 },
      best: { moonlight: { easy: result, hard: 7, normal: { score: 'lots' } }, winter: 3 },
      ranks: { precision: 4, survival: { winter: { easy: result } } },
      progress: { plays: 'many', days: 3, lastDay: 'yesterday', history: { moonlight: { easy: {}, hard: [null, { score: 1, accuracy: 0.5 }, 'x'] } }, unlocked: [], achievements: { a: 1, b: {} } },
      runs: { endless: { easy: 'far' }, marathon: 9 },
      presets: [{ name: {}, look: {} }, { name: 'mine', look: { environment: 'nowhere' } }],
      playlists: [{ id: {}, name: 'x' }, null],
    };
    store.restore(JSON.stringify({ cadence: 'save', save }));
    expect(store.settings).toEqual({ ...DEFAULTS, speed: 2, offset: 40 });
    expect(store.best).toEqual({ moonlight: { easy: result } });
    expect(store.ranks).toMatchObject({ precision: {}, survival: { winter: { easy: result } } });
    expect(store.progress).toEqual({ days: 3, history: { moonlight: { hard: [{ score: 1, accuracy: 0.5 }] } }, achievements: { a: 1 } });
    expect(store.runs).toEqual({ endless: {} });
    expect(store.presets.map((p) => p.name)).toEqual(['mine']);
    expect(store.playlists).toEqual([]);
  });

  it('knows when the device refused to keep something', () => {
    const map = shelf();
    const store = new Store(map);
    expect(store.save()).toBe(true);
    map.setItem = () => { throw new Error('full'); };
    store.record('winter', 'easy', result);
    expect(store.kept).toBe(false);
  });

  it('forgets scores but keeps settings unless asked for both', () => {
    const store = new Store(shelf());
    store.settings.speed = 1.3;
    store.record('fur-elise', 'hard', result);
    store.forget();
    expect(store.bestFor('fur-elise', 'hard')).toBe(null);
    expect(store.settings.speed).toBe(1.3);
    store.forget(true);
    expect(store.settings.speed).toBe(1);
  });
});
