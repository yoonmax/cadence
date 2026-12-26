import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AudioClock } from '../../src/audio/timeline.js';
import { modeFor } from '../../src/game/modes.js';
import { ReplayError, simulate } from '../../src/game/replay.js';
import { Session } from '../../src/game/session.js';
import { unpackSong } from '../../src/game/song.js';

const note = (time, lane, duration = 0, index = 0) => ({ index, time, lane, duration, tones: [index], chord: 0, glide: 0, partner: -1 });
const chart = (rows) => rows.map(([time, lane, duration = 0], index) => note(time, lane, duration, index));
const steady = (count, gap = 0.5, from = 1) => chart(Array.from({ length: count }, (_, i) => [from + i * gap, i % 4]));

function pieceOf(notes, { recording = false } = {}) {
  return {
    id: 'piece',
    recording,
    countPulse: 0.5,
    duration: notes[notes.length - 1].time + 1,
    melody: notes.map((n) => ({ time: n.time, ring: 0.3, midi: 60, sample: 0, gain: 1 })),
    charts: { easy: { notes }, normal: { notes }, hard: { notes } },
  };
}

function rig(notes, options = {}, { latency = 0.02, offset = 0, habit = 0, recording = false } = {}) {
  let ms = 1000;
  let audio = 1;
  const ctx = { outputLatency: latency, get currentTime() { return audio; } };
  const clock = new AudioClock(ctx, () => ms);
  const sounds = [];
  const backing = [];
  const engine = {
    ctx,
    clock,
    voices: new Set(),
    music: 'music',
    finished: 'finished',
    startBacking: (clip, at, position, fade, bus, rate) => backing.push({ clip, at, position, bus, rate }),
    stopBacking: () => {},
    silence: () => {},
    release: () => {},
    effect: (name, how) => sounds.push({ name, ...how }),
    playTone: (piano, tone, how) => {
      sounds.push({ name: 'tone', tone, ...how });
      return how;
    },
  };
  const song = pieceOf(notes, { recording });
  const seen = [];
  const session = new Session({ engine, song, level: 'hard', clips: { backing: 'clip', piano: [] }, settings: { offset, habit }, ...options });
  for (const name of ['judged', 'count', 'finished', 'health', 'fell', 'loop', 'milestone', 'broken']) session.on(name, (value) => seen.push([name, value]));
  const step = (seconds) => {
    ms += seconds * 1000;
    audio += seconds;
    clock.sample();
  };
  const now = () => session.transport.heardAt(ms) - (offset / 1000) * session.rate - (habit / 1000) * session.rate;
  // The page time at which the judge would read `time`.
  const stamp = (time) => ms - ((now() - time) / session.rate) * 1000;
  return {
    session,
    engine,
    song,
    seen,
    sounds,
    backing,
    step,
    now,
    stamp,
    of: (name) => seen.filter(([n]) => n === name).map(([, v]) => v),
    // Runs until song time `until`, or the end of a loop, pressing and releasing as `acts` come due.
    run(until, acts = []) {
      const queue = [...acts].sort((a, b) => a[0] - b[0]);
      const passes = session.passes;
      for (let guard = 0; guard < 100000 && session.phase === 'playing' && session.passes === passes && now() < until; guard += 1) {
        step(1 / 120);
        while (queue.length && queue[0][0] <= now()) {
          const [time, kind, lane] = queue.shift();
          session[kind](lane, stamp(time));
        }
        session.update(ms);
      }
    },
  };
}

const perfectly = (notes, lean = 0) => notes.flatMap((n) => [[n.time + lean, 'press', n.lane], [n.time + lean + Math.max(n.duration, 0.05), 'release', n.lane]]);

describe('a standard performance', () => {
  it('judges to a tenth of a millisecond and finishes with a perfect score', () => {
    const notes = chart([[1, 0], [1.5, 1, 1], [3, 2]]);
    const r = rig(notes);
    r.session.begin();
    r.run(10, perfectly(notes, 0.012345));
    expect(r.of('finished')[0]).toMatchObject({ score: 1000000, fullCombo: true, total: 3 });
    expect(r.of('finished')[0]).not.toHaveProperty('fell');
    for (const hit of r.session.log.filter((e) => e.type === 'hit')) {
      expect(hit.delta).toBeCloseTo(0.0123, 9);
      expect(hit.at).toBe(Math.round(hit.at * 1e4) / 1e4);
    }
    expect(r.session.health).toBe(1);
    expect(r.session.replay().category).toBe('standard');
  });

  it('takes the offset and habit off what was heard', () => {
    const notes = steady(3);
    const r = rig(notes, {}, { offset: 120, habit: -20 });
    r.session.begin();
    r.run(10, perfectly(notes));
    expect(r.of('finished')[0].counts.perfect).toBe(3);
  });

  it('counts in with three pulses', () => {
    const r = rig(steady(3));
    r.session.begin();
    r.run(1.2);
    expect(r.of('count')).toEqual([3, 2, 1]);
  });

  it('can be driven from the middle, as the browser scenarios do', () => {
    const r = rig(steady(8));
    const { session } = r;
    const at = session.engine.ctx.currentTime + 0.4;
    session.transport.start(at, 3);
    session.play(at, 3);
    session.pulses = [];
    session.judge.advance(3 + session.judge.windows.good + 0.001);
    session.cursor = session.notes.findIndex((n) => n.time > 3);
    session.phase = 'playing';
    r.run(20);
    expect(r.of('finished')).toHaveLength(1);
    expect(() => session.replay()).not.toThrow();
  });
});

describe('pause and resume', () => {
  it('keeps a held note, forgets the key and rewinds the music', () => {
    const notes = chart([[1, 0, 2], [5, 1]]);
    const r = rig(notes);
    r.session.begin();
    r.run(1.5, [[1, 'press', 0]]);
    r.session.pause(r.stamp(r.now()));
    expect(r.of('judged').map((e) => e.type)).toEqual(['hit', 'holdEnd']);
    r.session.release(0, r.stamp(r.now()));
    r.step(3);
    r.session.resume();
    expect(r.backing[r.backing.length - 1].position).toBeLessThan(0.2);
    // A key let go after the pause holds nothing and leaves no trace.
    r.session.release(0, r.stamp(r.now()));
    r.run(10, [[5, 'press', 1]]);
    const replay = r.session.replay();
    expect(replay.entries.map(([kind]) => kind)).toEqual([0, 2, 0, 4]);
    expect(r.of('finished')[0]).toMatchObject({ score: 1000000 });
  });
});

describe('precision', () => {
  it('halves the windows and keeps its own scores', () => {
    const notes = steady(4);
    const plain = rig(notes);
    const strict = rig(notes, { mode: modeFor('precision') });
    for (const r of [plain, strict]) {
      r.session.begin();
      r.run(10, perfectly(notes, 0.04));
    }
    expect(plain.of('finished')[0].counts.perfect).toBe(4);
    expect(strict.of('finished')[0].counts.great).toBe(4);
    expect(strict.session.replay().category).toBe('precision');
  });

  it('records marathon and endless pieces as standard ones', () => {
    for (const id of ['marathon', 'endless']) expect(rig(steady(3), { mode: modeFor(id) }).session.replay().category).toBe('standard');
    for (const id of ['flow', 'zen', 'practice']) expect(rig(steady(3), { mode: modeFor(id) }).session.replay().category).toBeNull();
  });
});

describe('survival', () => {
  const mode = modeFor('survival');

  it('ends after ten misses, and counts nothing afterwards', () => {
    const r = rig(steady(30), { mode });
    r.session.begin();
    r.run(30);
    expect(r.session.phase).toBe('fell');
    expect(r.session.health).toBe(0);
    expect(r.of('fell')).toHaveLength(1);
    expect(r.of('fell')[0]).toMatchObject({ fell: true, health: 0, counts: { miss: 10 }, total: 30 });
    expect(r.of('finished')).toHaveLength(0);
    expect(r.of('health').map((v) => Math.round(v * 10))).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    const replay = r.session.replay();
    expect(simulate(replay, r.song.charts.hard.notes)).toMatchObject({ reason: 'fell', summary: r.of('fell')[0] });
    r.session.stop();
    expect(r.session.replay().entries).toEqual(replay.entries);
  });

  it('drains in the order things happened when several lanes are looked at together', () => {
    const notes = chart([[1, 3], [1.1, 2], [1.2, 1], [1.3, 0], [1.4, 3], [1.5, 2], [1.6, 1], [1.7, 0], [1.8, 3], [1.9, 2], [2, 1]]);
    const r = rig(notes, { mode });
    r.session.begin();
    r.run(0.5);
    r.step(3);
    r.session.update(r.stamp(r.now()) + 0);
    expect(r.of('judged').map((e) => e.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('charges slips half a miss and heals slowly with perfect touches', () => {
    const notes = steady(20);
    const r = rig(notes, { mode });
    r.session.begin();
    r.run(1.05, [[1, 'press', 2]]);
    expect(r.session.health).toBe(0.95);
    r.run(30, perfectly(notes));
    expect(r.session.health).toBe(1);
  });
});

describe('milestones', () => {
  it('announces 25, 50, 100, 250, 500 and every further 250', () => {
    const notes = steady(1001, 0.13);
    const r = rig(notes, { auto: true }, { recording: true });
    r.session.begin();
    r.run(200);
    expect(r.of('milestone')).toEqual([25, 50, 100, 250, 500, 750, 1000]);
  });

  it('says when a long combo is lost, and nothing about a short one', () => {
    const notes = steady(50);
    const r = rig(notes);
    r.session.begin();
    r.run(40, perfectly(notes.filter((n) => n.index !== 10 && n.index !== 40)));
    expect(r.of('broken')).toEqual([29]);
  });
});

describe('zen', () => {
  const notes = chart([[1, 0], [1.5, 1, 1], [3, 2], [3.5, 3], [4, 0]]);

  it('plays everything by itself and shows its hands', () => {
    const r = rig(notes, { mode: modeFor('zen') });
    const keys = [];
    r.session.performed = { press: (lane) => keys.push(`+${lane}`), release: (lane) => keys.push(`-${lane}`) };
    r.session.begin();
    r.run(10);
    expect(r.of('finished')[0]).toMatchObject({ score: 1000000 });
    expect(keys.filter((k) => k.startsWith('+'))).toEqual(['+0', '+1', '+2', '+3', '+0']);
    expect(keys.filter((k) => k.startsWith('-'))).toHaveLength(5);
  });

  it('leaves a note to a hand that takes it, and never cuts short what it is holding', () => {
    const r = rig(notes, { mode: modeFor('zen') });
    const keys = [];
    r.session.performed = { press: (lane) => keys.push(lane), release: () => {} };
    r.session.begin();
    r.run(10, [[0.9, 'press', 0], [0.95, 'release', 0], [1.8, 'press', 1], [1.9, 'release', 1],
      [2.2, 'press', 2], [2.25, 'release', 2], [3.05, 'press', 2], [3.1, 'release', 2]]);
    // The first note was taken early. A hand already on the third lane is waited for.
    expect(keys).toEqual([1, 3, 0]);
    expect(r.of('judged').filter((e) => e.type === 'holdEnd')[0].clean).toBe(true);
    expect(r.of('finished')[0].counts.miss).toBe(0);
  });
});

describe('practice', () => {
  const notes = steady(12, 0.5, 1);
  const practice = { from: 2, to: 4, rate: 1, clip: null };

  it('loops a stretch with a bar of lead-in, judging only what is in it', () => {
    const r = rig(notes, { mode: modeFor('practice'), practice });
    r.session.begin();
    expect(r.backing[0].position).toBeCloseTo(0.5, 9);
    r.run(9, perfectly(notes.slice(2, 6)));
    r.run(9, perfectly(notes.slice(3, 6)));
    const loops = r.of('loop');
    expect(loops.map((p) => p.number)).toEqual([1, 2]);
    expect(loops[0].summary).toMatchObject({ total: 4, maxCombo: 4, fullCombo: true });
    expect(loops[0].events.map((e) => e.index)).toEqual([2, 3, 4, 5]);
    expect(loops[1].summary.counts).toMatchObject({ perfect: 3, miss: 1 });
    expect(r.of('finished')).toHaveLength(0);
    expect(r.of('count').slice(0, 6)).toEqual([3, 2, 1, 3, 2, 1]);
    expect(r.session.replay().category).toBeNull();
  });

  it('keeps windows in real time and slows the clock and the backing', () => {
    const r = rig(notes, { mode: modeFor('practice'), practice: { from: 2, to: 4, rate: 0.5, clip: 'slow' } });
    r.session.begin();
    expect(r.backing[0]).toMatchObject({ clip: 'slow', rate: 0.5 });
    expect(r.session.judge.windows.perfect).toBeCloseTo(0.0225, 9);
    const began = r.now();
    r.step(1);
    expect(r.now() - began).toBeCloseTo(0.5, 2);
    r.run(9, perfectly(notes.slice(2, 6), 0.02));
    expect(r.of('loop')[0].summary.counts.perfect).toBe(4);
  });

  it('will not slow a piece without a slowed clip', () => {
    expect(() => rig(notes, { practice: { from: 2, to: 4, rate: 0.5 } })).toThrow(/clip/);
  });

  it('survives pause and resume inside a loop', () => {
    const r = rig(notes, { mode: modeFor('practice'), practice });
    r.session.begin();
    r.run(2.6, perfectly(notes.slice(2, 4)));
    r.session.pause(r.stamp(r.now()));
    r.step(1);
    r.session.resume();
    r.run(9, perfectly(notes.slice(4, 6)));
    expect(r.of('loop')[0].summary.counts.perfect).toBe(4);
  });
});

describe('watching a replay', () => {
  const notes = chart([[1, 0], [1.5, 1, 1], [3, 2], [3.5, 3], [4, 0], [4.5, 1]]);
  const recorded = (mode = 'standard') => {
    const r = rig(notes, { mode: modeFor(mode) });
    r.session.begin();
    r.run(2, [[1.02, 'press', 0], [1.08, 'release', 0], [1.47, 'press', 1]]);
    r.session.pause(r.stamp(r.now()));
    r.step(1);
    r.session.resume();
    r.run(20, [[3.1, 'press', 2], [3.15, 'release', 2], [3.6, 'press', 0], [3.7, 'release', 0], [4.02, 'press', 0], [4.1, 'release', 0]]);
    return { replay: r.session.replay(), summary: r.session.summary(), log: r.session.log };
  };

  it('performs it again, note for note, and ignores the watcher', () => {
    const { replay, summary, log } = recorded();
    const r = rig(notes, { replay });
    const keys = [];
    r.session.performed = { press: (lane) => keys.push(lane), release: () => {} };
    r.session.begin();
    r.session.press(3, 1200);
    r.run(2.5);
    r.session.pause(r.stamp(r.now()));
    r.session.resume();
    r.run(20);
    expect(r.of('finished')[0]).toEqual(summary);
    expect(r.session.log).toEqual(log);
    expect(keys).toEqual([0, 1, 2, 0, 0]);
    expect(r.session.replay()).toBe(replay);
  });

  it('sounds each note where the player struck it', () => {
    const { replay } = recorded();
    const r = rig(notes, { replay });
    r.session.begin();
    r.run(20);
    const struck = r.sounds.filter((s) => s.name === 'tone').map((s) => r.session.transport.songTimeAt(s.at));
    expect(struck.map((t) => Math.round(t * 100) / 100)).toEqual([1.02, 1.47, 3.1, 4.02]);
  });

  it('falls where the recorded run fell', () => {
    const many = steady(14);
    const first = rig(many, { mode: modeFor('survival') });
    first.session.begin();
    first.run(20);
    const r = rig(many, { replay: first.session.replay() });
    r.session.begin();
    r.run(20);
    expect(r.session.mode.id).toBe('survival');
    expect(r.of('fell')[0]).toEqual(first.of('fell')[0]);
  });

  it('refuses a replay of another chart', () => {
    const { replay } = recorded();
    expect(() => rig(steady(5), { replay })).toThrow(ReplayError);
  });
});

describe('a real chart', () => {
  it('plays through by itself in every mode that runs to the end', () => {
    const song = unpackSong(JSON.parse(readFileSync(new URL('../../public/audio/ode-to-joy/song.json', import.meta.url))));
    for (const id of ['standard', 'precision', 'survival', 'pulse', 'zen', 'flow']) {
      const r = rig(song.charts.hard.notes, { mode: modeFor(id), auto: true }, { recording: true });
      r.session.begin();
      r.run(200);
      expect(r.of('finished')[0]).toMatchObject({ score: 1000000 });
    }
  });
});
