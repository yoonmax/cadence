// The large things a player keeps on this device: replays and imported music, in IndexedDB.
// Where that is missing or refused, they last only as long as the page, and `lasting` says so.

const NAME = 'cadence-vault';
const VERSION = 1;
const KEPT = 60;          // newest replays kept, besides every best and favorite
const PATIENCE = 4000;    // some browsers never answer a request to open

export class VaultError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = 'VaultError';
  }
}

class Memory {
  constructor() {
    this.stores = { replays: new Map(), songs: new Map() };
  }

  async get(name, id) {
    return this.stores[name].get(id) ?? null;
  }

  async all(name) {
    return [...this.stores[name].values()];
  }

  async write(name, puts, deletes = []) {
    for (const item of puts) this.stores[name].set(item.id, item);
    for (const id of deletes) this.stores[name].delete(id);
  }
}

class Database {
  constructor(db) {
    this.db = db;
  }

  read(name, ask) {
    return new Promise((done, fail) => {
      const request = ask(this.db.transaction(name, 'readonly').objectStore(name));
      request.onsuccess = () => done(request.result ?? null);
      request.onerror = () => fail(request.error);
    });
  }

  get(name, id) {
    return this.read(name, (store) => store.get(id));
  }

  all(name) {
    return this.read(name, (store) => store.getAll());
  }

  // Resolves only once the change is committed.
  write(name, puts, deletes = []) {
    return new Promise((done, fail) => {
      const change = this.db.transaction(name, 'readwrite');
      change.oncomplete = () => done();
      change.onabort = () => fail(change.error);
      change.onerror = () => fail(change.error);
      const store = change.objectStore(name);
      for (const item of puts) store.put(item);
      for (const id of deletes) store.delete(id);
    });
  }
}

// Each step adds to what the one before left, so any older database is brought forward.
function upgrade(db, from) {
  if (from < 1) {
    db.createObjectStore('replays', { keyPath: 'id' });
    db.createObjectStore('songs', { keyPath: 'id' });
  }
}

function factory() {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

const newest = (a, b) => b.date - a.date || (a.id < b.id ? 1 : -1);
const strongest = (a, b) => b.score - a.score || newest(a, b);
const chartOf = (r) => `${r.key}|${r.level}|${r.category}`;

// Which replays may be let go: not among the newest, not a best, not a favorite.
function spare(replays) {
  const sorted = [...replays].sort(newest);
  const keep = new Set(sorted.slice(0, KEPT).map((r) => r.id));
  const best = new Map();
  for (const r of sorted) {
    if (r.favorite) keep.add(r.id);
    if (!r.category) continue;
    const held = best.get(chartOf(r));
    if (!held || r.score > held.score) best.set(chartOf(r), r);
  }
  for (const r of best.values()) keep.add(r.id);
  return sorted.filter((r) => !keep.has(r.id)).map((r) => r.id);
}

export class Vault {
  constructor(indexed = factory()) {
    this.indexed = indexed;
    this.lasting = Boolean(indexed);
    this.opening = null;
    this.serial = 0;
  }

  // Resolves to `lasting`, once it is known.
  async ready() {
    await this.open();
    return this.lasting;
  }

  open() {
    this.opening ||= this.connect().catch(() => {
      this.lasting = false;
      return new Memory();
    });
    return this.opening;
  }

  connect(version = VERSION) {
    return new Promise((done, fail) => {
      if (!this.indexed) {
        fail(new Error('no database'));
        return;
      }
      const request = version ? this.indexed.open(NAME, version) : this.indexed.open(NAME);
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        fail(new Error('no answer'));
      }, PATIENCE);
      request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion);
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (late) {
          db.close();
          return;
        }
        // Let a newer copy of the game upgrade; the next call opens again.
        db.onversionchange = () => {
          db.close();
          this.opening = null;
        };
        done(new Database(db));
      };
      request.onerror = () => {
        clearTimeout(timer);
        // A newer version of the game has been here: use its database as it stands.
        if (version && request.error?.name === 'VersionError') this.connect(0).then(done, fail);
        else fail(request.error);
      };
    });
  }

  async attempt(message, work) {
    const backend = await this.open();
    try {
      return await work(backend);
    } catch (error) {
      throw new VaultError(message, error);
    }
  }

  reading(work) {
    return this.attempt('could not read what is saved on this device.', work);
  }

  writing(work) {
    return this.attempt('could not save on this device. storage may be full.', work);
  }

  // `{ key, level, category, score, accuracy, date, bytes, favorite }`, where `key` is the
  // chart's score key and `bytes` the encoded replay. Resolves to its id.
  async putReplay(replay) {
    this.serial += 1;
    const date = replay.date ?? Date.now();
    const item = {
      ...replay, date, favorite: Boolean(replay.favorite), id: replay.id ?? `${date.toString(36)}-${this.serial}-${Math.floor(Math.random() * 1e9).toString(36)}`,
    };
    await this.writing((backend) => backend.write('replays', [item]));
    try {
      const backend = await this.open();
      const old = spare(await backend.all('replays'));
      if (old.length) await backend.write('replays', [], old);
    } catch {
      // The replay is saved; tidying can wait for the next one.
    }
    return item.id;
  }

  getReplay(id) {
    return this.reading((backend) => backend.get('replays', id));
  }

  async listReplays() {
    return (await this.reading((backend) => backend.all('replays'))).sort(newest);
  }

  async bestReplay(key, level, category = 'standard') {
    const wanted = chartOf({ key, level, category });
    const all = await this.reading((backend) => backend.all('replays'));
    return all.filter((r) => chartOf(r) === wanted).sort(strongest)[0] ?? null;
  }

  async favorReplay(id, favorite = true) {
    const replay = await this.getReplay(id);
    if (!replay) return false;
    await this.writing((backend) => backend.write('replays', [{ ...replay, favorite }]));
    return true;
  }

  removeReplay(id) {
    return this.writing((backend) => backend.write('replays', [], [id]));
  }

  // `{ entry, chart, audio: Blob, at }`, filed under the entry's id.
  async putSong(song) {
    await this.writing((backend) => backend.write('songs', [{ ...song, id: song.entry.id, at: song.at ?? Date.now() }]));
    return song.entry.id;
  }

  getSong(id) {
    return this.reading((backend) => backend.get('songs', id));
  }

  async listSongs() {
    return (await this.reading((backend) => backend.all('songs'))).sort((a, b) => b.at - a.at);
  }

  removeSong(id) {
    return this.writing((backend) => backend.write('songs', [], [id]));
  }

  // Counts and bytes held here, with the browser's own estimate of the room where it gives one.
  async usage() {
    const [replays, songs] = await Promise.all([this.listReplays(), this.listSongs()]);
    let bytes = 0;
    for (const r of replays) bytes += r.bytes?.byteLength ?? 0;
    for (const s of songs) bytes += s.audio?.size ?? s.audio?.byteLength ?? 0;
    let estimate = null;
    try {
      estimate = await globalThis.navigator?.storage?.estimate?.();
    } catch {
      estimate = null;
    }
    return { replays: replays.length, songs: songs.length, bytes, used: estimate?.usage ?? null, quota: estimate?.quota ?? null };
  }
}
