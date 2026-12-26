import { describe, expect, it } from 'vitest';
import { Vault, VaultError } from '../../src/data/vault.js';

// Just enough of IndexedDB to drive the vault: versions, stores, transactions that commit.
function fakeIndexedDB({ version = 0, refuse = false } = {}) {
  const stores = new Map();
  const state = { version, full: false, opened: 0 };
  const later = (fn) => queueMicrotask(fn);
  const db = {
    createObjectStore: (name) => stores.set(name, new Map()),
    close() {},
    transaction(name) {
      if (!stores.has(name) || state.closed) throw new Error('InvalidStateError');
      const work = [];
      const change = {
        objectStore: () => {
          const ask = (run) => {
            const request = {};
            work.push(() => {
              request.result = run(stores.get(name));
              request.onsuccess?.();
            });
            return request;
          };
          return {
            get: (id) => ask((map) => map.get(id)),
            getAll: () => ask((map) => [...map.values()]),
            put: (item) => ask((map) => map.set(item.id, structuredClone(item))),
            delete: (id) => ask((map) => map.delete(id)),
          };
        },
      };
      later(() => {
        if (state.full) {
          change.error = new Error('QuotaExceededError');
          change.onabort?.();
          return;
        }
        work.forEach((run) => run());
        change.oncomplete?.();
      });
      return change;
    },
  };
  return {
    stores,
    state,
    open(name, wanted) {
      state.opened += 1;
      const request = {};
      later(() => {
        if (refuse) {
          request.error = { name: 'InvalidStateError' };
          request.onerror();
          return;
        }
        if (wanted !== undefined && wanted < state.version) {
          request.error = { name: 'VersionError' };
          request.onerror();
          return;
        }
        request.result = db;
        if (wanted > state.version) {
          const oldVersion = state.version;
          state.version = wanted;
          request.onupgradeneeded({ oldVersion });
        }
        request.onsuccess();
      });
      return request;
    },
  };
}

const replay = (over = {}) => ({ key: 'winter', level: 'hard', category: 'standard', score: 100, accuracy: 0.9, date: 1, bytes: new Uint8Array(10), ...over });

describe.each([
  ['in a database', () => new Vault(fakeIndexedDB()), true],
  ['in memory', () => new Vault(null), false],
])('the vault %s', (name, make, lasting) => {
  it('says whether it will last', async () => {
    expect(await make().ready()).toBe(lasting);
  });

  it('keeps replays and finds the best of a chart', async () => {
    const vault = make();
    const first = await vault.putReplay(replay({ score: 500, date: 1 }));
    await vault.putReplay(replay({ score: 900, date: 2 }));
    await vault.putReplay(replay({ score: 999, date: 3, category: 'precision' }));
    expect((await vault.getReplay(first)).score).toBe(500);
    expect((await vault.bestReplay('winter', 'hard')).score).toBe(900);
    expect((await vault.bestReplay('winter', 'hard', 'precision')).score).toBe(999);
    expect(await vault.bestReplay('winter', 'easy')).toBeNull();
    expect((await vault.listReplays()).map((r) => r.date)).toEqual([3, 2, 1]);
    await vault.removeReplay(first);
    expect(await vault.getReplay(first)).toBeNull();
  });

  it('keeps the newest sixty, every best and every favorite', async () => {
    const vault = make();
    const best = await vault.putReplay(replay({ score: 9999, date: 1 }));
    const other = await vault.putReplay(replay({ key: 'moonlight', score: 1, date: 2 }));
    const loved = await vault.putReplay(replay({ score: 2, date: 3 }));
    expect(await vault.favorReplay(loved)).toBe(true);
    const plain = await vault.putReplay(replay({ score: 3, date: 4 }));
    for (let i = 0; i < 70; i += 1) await vault.putReplay(replay({ date: 10 + i }));
    const kept = (await vault.listReplays()).map((r) => r.id);
    expect(kept).toHaveLength(63);
    expect(kept).toEqual(expect.arrayContaining([best, other, loved]));
    expect(kept).not.toContain(plain);
    expect(await vault.favorReplay('nothing')).toBe(false);
  });

  it('keeps imported pieces and says how much is held', async () => {
    const vault = make();
    await vault.putSong({ entry: { id: 'my-a' }, chart: { id: 'my-a' }, audio: new Uint8Array(1000), at: 1 });
    await vault.putSong({ entry: { id: 'my-b' }, chart: {}, audio: new Uint8Array(500), at: 2 });
    expect((await vault.getSong('my-a')).chart.id).toBe('my-a');
    expect((await vault.listSongs()).map((s) => s.id)).toEqual(['my-b', 'my-a']);
    await vault.putReplay(replay());
    expect(await vault.usage()).toMatchObject({ replays: 1, songs: 2, bytes: 1510 });
    await vault.removeSong('my-a');
    expect(await vault.getSong('my-a')).toBeNull();
  });
});

describe('when the database will not cooperate', () => {
  it('falls back to memory if opening is refused', async () => {
    const vault = new Vault(fakeIndexedDB({ refuse: true }));
    expect(await vault.ready()).toBe(false);
    await vault.putReplay(replay());
    expect(await vault.listReplays()).toHaveLength(1);
  });

  it('rejects a failed write in plain words', async () => {
    const indexed = fakeIndexedDB();
    const vault = new Vault(indexed);
    await vault.ready();
    indexed.state.full = true;
    await expect(vault.putReplay(replay())).rejects.toThrow(VaultError);
    await expect(vault.putSong({ entry: { id: 'my-a' } })).rejects.toThrow('could not save on this device. storage may be full.');
    indexed.state.closed = true;
    await expect(vault.listReplays()).rejects.toThrow('could not read');
  });

  it('creates its stores once and opens a newer database as it stands', async () => {
    const indexed = fakeIndexedDB();
    await new Vault(indexed).putReplay(replay());
    expect(indexed.state.version).toBe(1);
    const again = new Vault(indexed);
    expect(await again.listReplays()).toHaveLength(1);
    indexed.state.version = 7;
    const older = new Vault(indexed);
    expect(await older.ready()).toBe(true);
    expect(await older.listReplays()).toHaveLength(1);
  });

  it('opens only once however many ask', async () => {
    const indexed = fakeIndexedDB();
    const vault = new Vault(indexed);
    await Promise.all([vault.listReplays(), vault.listSongs(), vault.ready()]);
    expect(indexed.state.opened).toBe(1);
  });
});
