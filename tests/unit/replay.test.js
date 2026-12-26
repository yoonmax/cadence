import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AudioClock } from '../../src/audio/timeline.js';
import { MODES, modeFor } from '../../src/game/modes.js';
import {
  DUEL, Ghost, ReplayError, decode, encode, fingerprint, fromLink, matches, reasonOf, scoreKey, simulate, toLink,
} from '../../src/game/replay.js';
import { seeded } from '../../src/game/runs.js';
import { Session } from '../../src/game/session.js';
import { unpackSong } from '../../src/game/song.js';
import { DEFAULT_LOOK } from '../../src/look/registry.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../../public/audio/${path}`, import.meta.url)));
const etude = unpackSong(read('revolutionary-etude/song.json'));
const scored = MODES.filter((m) => m.category || m.run);

// A chart with chords, holds and quick repeats, different for every seed.
function invented(random) {
  const notes = [];
  const free = [0, 0, 0, 0];
  let time = 0.5 + random();
  const count = 12 + Math.floor(random() * 40);
  while (notes.length < count) {
    const lanes = [0, 1, 2, 3].filter((l) => free[l] <= time);
    const size = random() < 0.15 ? 2 : 1;
    for (let k = 0; k < size && lanes.length; k += 1) {
      const lane = lanes.splice(Math.floor(random() * lanes.length), 1)[0];
      const duration = random() < 0.2 ? Math.round((0.2 + random()) * 1e4) / 1e4 : 0;
      notes.push({ index: notes.length, time, lane, duration, tones: [notes.length], chord: 0, glide: 0, partner: -1 });
      free[lane] = time + duration + 0.12;
    }
    time = Math.round((time + 0.1 + random() * 0.5) * 1e4) / 1e4;
  }
  return notes;
}

function engineRig() {
  let ms = 1000;
  let audio = 1;
  const ctx = { outputLatency: 0.02, get currentTime() { return audio; } };
  const clock = new AudioClock(ctx, () => ms);
  const engine = {
    ctx, clock, voices: new Set(), music: {}, finished: {},
    startBacking() {}, stopBacking() {}, silence() {}, release() {}, effect() {}, playTone: () => ({}),
  };
  return {
    engine,
    get ms() { return ms; },
    step(seconds) {
      ms += seconds * 1000;
      audio += seconds;
      clock.sample();
    },
  };
}

// A whole performance by clumsy, hurried or absent-minded hands: late handling of events,
// pauses and their rewinds, holds dropped, stray keys and survival runs that die.
function perform(seed, { mode, level } = {}) {
  const random = seeded(seed);
  const gauss = () => (random() + random() + random() - 1.5) * 2;
  const notes = invented(random);
  const song = {
    id: 'invented', recording: true, countPulse: 0.4, duration: notes[notes.length - 1].time + 1,
    melody: [{ time: notes[0].time }], charts: { easy: { notes }, normal: { notes }, hard: { notes } },
  };
  const how = mode ?? scored[Math.floor(random() * scored.length)];
  const at = level ?? ['easy', 'normal', 'hard'][Math.floor(random() * 3)];
  const rig = engineRig();
  const session = new Session({
    engine: rig.engine, song, level: at, clips: { backing: {}, piano: [] }, mode: how,
    settings: { offset: Math.round((random() - 0.5) * 300), habit: Math.round((random() - 0.5) * 80) },
  });
  const skill = random();
  const sigma = 0.01 + skill * 0.12;
  const absent = skill > 0.8 ? 0.5 : skill * 0.15;
  const acts = [];
  const plan = (from) => {
    for (const n of notes) {
      if (n.time < from || random() < absent) continue;
      const down = n.time + gauss() * sigma;
      const up = down + (n.duration ? n.duration * (random() < 0.25 ? random() : 1) : 0.04 + random() * 0.1);
      acts.push([down, 'press', n.lane], [up, 'release', n.lane]);
    }
    acts.sort((a, b) => a[0] - b[0]);
  };
  plan(-Infinity);
  const offsets = session.settings;
  const now = () => session.transport.heardAt(rig.ms) - offsets.offset / 1000 - offsets.habit / 1000;
  let pauses = 0;
  let late = 0;
  session.begin();
  const lag = () => (random() < 0.3 ? random() * 0.06 : 0);
  for (let frame = 0; frame < 6000 && session.phase === 'playing'; frame += 1) {
    rig.step(0.004 + random() * (random() < 0.05 ? 0.3 : 0.04));
    while (acts.length && acts[0][0] <= now()) {
      const [time, kind, lane] = acts.shift();
      // The event's own stamp, however long after it the browser hands it over.
      const stamp = rig.ms - (now() - time) * 1000 - lag() * 1000;
      if (stamp < rig.ms - 30) late += 1;
      session[kind](lane, stamp);
    }
    if (random() < 0.02) session[random() < 0.6 ? 'press' : 'release'](Math.floor(random() * 4), rig.ms - random() * 40);
    session.update(rig.ms);
    if (random() < 0.006 && session.phase === 'playing' && pauses < 4) {
      pauses += 1;
      session.pause(rig.ms - random() * 30);
      session.release(Math.floor(random() * 4), rig.ms);
      rig.step(0.2 + random() * 2);
      session.resume();
      // Some hands play the rewound bar again.
      if (random() < 0.5) {
        acts.length = 0;
        plan(now());
      }
    }
    if (random() < 0.0006) session.stop();
  }
  return { session, notes, song, mode: how, level: at, pauses, late };
}

const signature = (events) => events.map((e) => `${e.type}:${e.index ?? e.lane}:${e.grade ?? ''}:${e.delta ?? ''}:${e.held ?? ''}:${e.clean ?? ''}:${e.slip ?? ''}@${e.at}`).join();

describe('replays are exact', () => {
  it('live, simulated and decoded agree over thousands of rough performances', () => {
    const seen = { fell: 0, finished: 0, stopped: 0, paused: 0, held: 0, late: 0, modes: new Set() };
    for (let seed = 1; seed <= 3200; seed += 1) {
      const { session, notes, mode, level, pauses, late } = perform(seed);
      const live = session.summary();
      const replay = session.replay({ look: DEFAULT_LOOK, date: 1.7e12 + seed });
      const again = decode(encode(replay));
      expect(again, `seed ${seed}`).toEqual(replay);
      for (const source of [replay, again]) {
        const run = simulate(source, notes, { level, mode });
        expect(run.summary, `seed ${seed} ${mode.id}`).toEqual(live);
        expect(signature(run.events), `seed ${seed} ${mode.id}`).toBe(signature(session.log));
      }
      seen[reasonOf(replay)] += 1;
      seen.paused += pauses ? 1 : 0;
      seen.late += late ? 1 : 0;
      seen.held += session.log.some((e) => e.type === 'holdEnd' && !e.clean) ? 1 : 0;
      seen.modes.add(mode.id);
    }
    expect([...seen.modes].sort()).toEqual(scored.map((m) => m.id).sort());
    expect(seen.fell).toBeGreaterThan(40);
    expect(seen.finished).toBeGreaterThan(1500);
    expect(seen.stopped).toBeGreaterThan(30);
    expect(seen.paused).toBeGreaterThan(1000);
    expect(seen.late).toBeGreaterThan(1000);
    expect(seen.held).toBeGreaterThan(300);
  }, 60000);

  it('performs again in a watching session with the same result', () => {
    for (let seed = 5; seed <= 600; seed += 3) {
      const first = perform(seed);
      const replay = decode(encode(first.session.replay({ date: 1 })));
      const rig = engineRig();
      const watch = new Session({ engine: rig.engine, song: first.song, level: first.level, clips: { backing: {}, piano: [] }, settings: { offset: 0, habit: 0 }, replay });
      watch.begin();
      for (let i = 0; i < 4000 && watch.phase === 'playing'; i += 1) {
        rig.step(1 / 60);
        watch.update(rig.ms, 0.025);
      }
      // Stopped short, the last hold may still be down when the recording ends.
      expect(watch.summary(), `seed ${seed}`).toEqual(first.session.summary());
      expect(signature(watch.log), `seed ${seed}`).toBe(signature(first.session.log));
      expect(['done', 'fell']).toContain(watch.phase);
    }
  }, 60000);
});

// Real chart, real hands: three minutes on the densest hard chart in the library.
function longRun() {
  const random = seeded(99);
  const notes = [];
  for (let shift = 0; shift < 180; shift += etude.duration) {
    for (const n of etude.charts.hard.notes) {
      if (n.time + shift < 180) notes.push({ ...n, index: notes.length, time: Math.round((n.time + shift) * 1e4) / 1e4 });
    }
  }
  const song = { ...etude, id: 'revolutionary-etude', recording: true, duration: 181, charts: { hard: { notes } } };
  const rig = engineRig();
  const session = new Session({ engine: rig.engine, song, level: 'hard', clips: { backing: {}, piano: [] }, settings: { offset: 0, habit: 0 } });
  const acts = [];
  for (const n of notes) {
    if (random() < 0.03) continue;
    const down = n.time + (random() + random() - 1) * 0.08;
    acts.push([down, 'press', n.lane], [down + Math.max(n.duration, 0.05 + random() * 0.05), 'release', n.lane]);
    if (random() < 0.01) acts.push([down + 0.03, 'press', (n.lane + 2) % 4]);
  }
  acts.sort((a, b) => a[0] - b[0]);
  session.begin();
  while (session.phase === 'playing') {
    rig.step(1 / 60);
    const heard = session.transport.heardAt(rig.ms);
    while (acts.length && acts[0][0] <= heard) {
      const [time, kind, lane] = acts.shift();
      session[kind](lane, rig.ms - (heard - time) * 1000);
    }
    session.update(rig.ms);
  }
  return { session, notes };
}

describe('size and speed', () => {
  const { session, notes } = longRun();
  const replay = session.replay({ look: DEFAULT_LOOK, date: 1.8e12 });

  it('keeps three minutes of a dense hard chart under 8 kB', () => {
    expect(notes.length).toBeGreaterThan(1200);
    expect(session.summary().counts.miss).toBeGreaterThan(20);
    expect(encode(replay).length).toBeLessThan(8 * 1024);
    expect(toLink(replay).length).toBeLessThan(32 * 1024);
  });

  it('simulates it in under 5 ms', () => {
    const times = Array.from({ length: 15 }, () => {
      const began = performance.now();
      simulate(replay, notes);
      return performance.now() - began;
    }).sort((a, b) => a - b);
    expect(times[7]).toBeLessThan(5);
  });

  it('gives a ghost that ends where the run ended', () => {
    const ghost = new Ghost(replay, notes);
    ghost.at(1e9);
    const summary = session.summary();
    expect([ghost.score, ghost.accuracy, ghost.combo]).toEqual([summary.score, summary.accuracy, ghost.combo]);
    expect(ghost.count).toBe(4);
    ghost.at(-10);
    expect([ghost.score, ghost.accuracy, ghost.combo, ghost.count]).toEqual([0, 1, 0, 0]);
    let previous = 0;
    const slots = ghost.recent.slice();
    for (let time = 0; time < 180; time += 0.5) {
      ghost.at(time);
      expect(ghost.score).toBeGreaterThanOrEqual(previous - 5000);
      previous = ghost.score;
      for (let i = 0; i < ghost.count; i += 1) {
        expect(ghost.recent[i].time).toBeLessThanOrEqual(time);
        expect(['perfect', 'great', 'good', 'miss']).toContain(ghost.recent[i].grade);
      }
    }
    expect(ghost.recent).toEqual(slots);
    ghost.recent.forEach((slot, i) => expect(slot).toBe(slots[i]));
    ghost.at(90);
    const half = simulate(replay, notes).events.filter((e) => e.at <= 90);
    expect(ghost.combo).toBeLessThanOrEqual(half.length);
    expect(ghost.score).toBeGreaterThan(summary.score * 0.3);
  });
});

describe('refusing what does not belong', () => {
  const run = perform(12, { mode: modeFor('standard'), level: 'hard' });
  const replay = run.session.replay({ date: 5 });

  it('knows a chart by what judging depends on', () => {
    const notes = run.notes.map((n) => ({ ...n }));
    expect(matches(replay, notes)).toBe(true);
    notes[2].lane = (notes[2].lane + 1) % 4;
    expect(matches(replay, notes)).toBe(false);
    expect(() => simulate(replay, notes)).toThrow(/different version/);
    expect(() => new Ghost(replay, notes)).toThrow(ReplayError);
  });

  it('refuses other scoring rules', () => {
    const old = { ...replay, rules: replay.rules + 1 };
    expect(matches(old, run.notes)).toBe(false);
    expect(() => simulate(old, run.notes)).toThrow(/scoring rules/);
    expect(() => fromLink(toLink(old), { songs: [{ id: 'invented' }] })).toThrow(/scoring rules/);
  });

  it('reads packed rows and unpacked notes alike', () => {
    const data = read('winter/song.json');
    expect(fingerprint(data.charts.hard.notes)).toBe(fingerprint(unpackSong(data).charts.hard.notes));
  });

  it('files imported charts under their own content', () => {
    expect(scoreKey({ id: 'winter', shelf: 'classics' }, 'hard')).toBe('winter');
    const mine = { id: 'my-abc', shelf: 'yours', charts: { hard: { notes: run.notes } } };
    const key = scoreKey(mine, 'hard');
    expect(key).toBe(`my-abc~${fingerprint(run.notes).toString(16)}`);
    expect(scoreKey({ id: 'my-abc', shelf: 'yours', fingerprints: { hard: fingerprint(run.notes) } }, 'hard')).toBe(key);
    expect(scoreKey({ ...mine, charts: { hard: { notes: run.notes.slice(1) } } }, 'hard')).not.toBe(key);
  });
});

describe('duel links', () => {
  const songs = [{ id: 'invented' }];
  let run;
  for (let seed = 21; !run || run.session.phase !== 'done'; seed += 1) run = perform(seed, { mode: modeFor('standard'), level: 'normal' });
  const replay = run.session.replay({ look: DEFAULT_LOOK, date: 1.79e12 });
  const link = toLink(replay);

  it('round trips through the public address', () => {
    expect(link.startsWith(DUEL)).toBe(true);
    expect(fromLink(link, { songs })).toEqual(replay);
    expect(fromLink(link.slice(link.indexOf('#')), { songs })).toEqual(replay);
    expect(fromLink(link.slice(link.indexOf('#') + 1), { songs })).toEqual(replay);
  });

  it('says plainly why it will not take one', () => {
    expect(() => fromLink(link, { songs: [] })).toThrow(/not here/);
    expect(() => fromLink(toLink({ ...replay, category: null, mode: 'flow' }), { songs })).toThrow(/finished performance/);
    expect(() => fromLink(`#duel=${'A'.repeat(40000)}`, { songs })).toThrow(ReplayError);
    for (const bad of [undefined, null, 7, '', '#', '#duel=', '#duel=!!!!', '#duel=AAAA', 'duel=a']) expect(() => fromLink(bad, { songs })).toThrow(ReplayError);
    for (const bad of [null, undefined, 'x', [1, 2], new Uint8Array(0), new Uint8Array(9), new Uint8Array(400000)]) expect(() => decode(bad)).toThrow(ReplayError);
  });

  it('survives ten thousand hostile inputs without any other error', () => {
    const random = seeded(4);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=+/#%. ';
    const word = (length) => Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)]).join('');
    const bytes = encode(replay);
    // With the checksum made good, damage reaches the parser itself.
    const sealed = (body) => {
      let hash = 0x811c9dc5;
      for (let i = 0; i < body.length - 4; i += 1) hash = Math.imul(hash ^ body[i], 0x01000193);
      new DataView(body.buffer).setUint32(body.length - 4, hash >>> 0, true);
      return body;
    };
    const link64 = (body) => `#duel=${Buffer.from(body).toString('base64url')}`;
    let slowest = 0;
    let parsed = 0;
    const strangers = [];
    const attempt = (work) => {
      const began = performance.now();
      try {
        const got = work();
        parsed += 1;
        // Whatever gets through must also be safe to play.
        simulate(got, run.notes);
        new Ghost(got, run.notes).at(3);
      } catch (error) {
        if (!(error instanceof ReplayError)) strangers.push(error);
      }
      slowest = Math.max(slowest, performance.now() - began);
    };
    for (let i = 0; i < 10000; i += 1) {
      const kind = i % 5;
      if (kind === 0) attempt(() => fromLink(`${random() < 0.5 ? '#duel=' : ''}${word(Math.floor(random() * 200))}`, { songs }));
      else if (kind === 1) {
        const body = Uint8Array.from({ length: Math.floor(random() * 300) }, () => random() * 256);
        if (random() < 0.5 && body.length > 8) body.set([0x63, 0x64, 1]);
        attempt(() => decode(body.length > 8 ? sealed(body) : body));
      } else if (kind === 2) {
        const at = Math.floor(random() * link.length);
        const broken = [link.slice(0, at), link.slice(0, at) + word(3) + link.slice(at + 3), link + link.slice(at), link.slice(at)][Math.floor(random() * 4)];
        attempt(() => fromLink(broken, { songs }));
      } else {
        const body = bytes.slice(0, kind === 3 ? bytes.length : 8 + Math.floor(random() * (bytes.length - 8)));
        const changes = 1 + Math.floor(random() * 4);
        for (let k = 0; k < changes; k += 1) body[3 + Math.floor(random() * (body.length - 3))] = random() * 256;
        const final = sealed(body);
        attempt(() => (random() < 0.5 ? decode(final) : fromLink(link64(final), { songs })));
      }
    }
    expect(strangers.slice(0, 3)).toEqual([]);
    expect(slowest).toBeLessThan(200);
    expect(parsed).toBeGreaterThan(20);
  }, 60000);
});
