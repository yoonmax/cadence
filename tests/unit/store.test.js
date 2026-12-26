import { describe, expect, it } from 'vitest';
import { Store } from '../../src/store.js';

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
    store.runs.endless = { pieces: 4 };
    store.progress.plays = 9;
    store.taught.push('pulse');
    store.save();
    const back = new Store(storage);
    expect(back.bestFor('winter', 'easy', 'precision').score).toBe(5);
    expect(back.bestFor('winter', 'easy')).toBeNull();
    expect([back.favorites, back.recent, back.playlists, back.runs, back.progress, back.taught]).toEqual([
      ['winter'], [{ song: 'winter', level: 'easy', at: 7 }], [{ id: 'a', name: 'cold', songs: ['winter'] }], { endless: { pieces: 4 } }, { plays: 9 }, ['pulse'],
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
