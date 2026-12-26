import { slowClip } from './audio/listener.js';
import { history, recordPerformance } from './data/progress.js';
import { analyse } from './game/insight.js';
import { modeFor } from './game/modes.js';
import { Ghost, ReplayError, decode, encode, matches, scoreKey } from './game/replay.js';
import { Endless, Run, marathonFor } from './game/runs.js';

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// The bell is tuned to C; this rate rings it on a piece's own tonic, up or down half an octave.
// Where no key is given, the note its tune returns to most is close enough to agree with it.
export function bellRate({ key, melody = [] }) {
  const [, letter, sign] = /^([A-G])(♯|#|♭|b)?/.exec(key ?? '') ?? [];
  let step = 0;
  if (letter) step = STEPS[letter] + (sign === '♯' || sign === '#' ? 1 : sign ? -1 : 0);
  else if (melody.length) {
    const heard = new Array(12).fill(0);
    for (const { midi, ring = 0.2 } of melody) heard[((midi % 12) + 12) % 12] += Math.min(ring, 1);
    step = heard.indexOf(Math.max(...heard));
  }
  return 2 ** ((step > 6 ? step - 12 : step) / 12);
}

// Everything around a performance that is neither playing it nor drawing it: what it needs
// before it starts, and what is kept once it ends.
export class Conductor {
  constructor({ store, engine, vault, songs }) {
    Object.assign(this, { store, engine, vault, songs });
  }

  // how: { mode, practice: { from, to, rate, climb }, replay, duel, set, run, order }
  async prepare(info, level, clips, how) {
    const mode = modeFor(how.replay?.mode ?? how.mode);
    const { notes } = clips.data.charts[level];
    const ready = { mode, replay: how.replay ?? null, practice: null, ghost: null, alone: false };
    if (how.practice) {
      const { from, to, rate = 1 } = how.practice;
      ready.practice = { from, to, rate, clip: rate === 1 ? null : await slowClip(this.engine.ctx, info.id, clips.backing, rate) };
    }
    if (how.duel) {
      if (!matches(how.duel, notes)) throw new ReplayError('this challenge was made for a different version of the piece');
      ready.ghost = new Ghost(how.duel, notes);
    } else if (mode.ghost) {
      ready.ghost = await this.shadow(info, level, notes);
      ready.alone = !ready.ghost;
    }
    return ready;
  }

  // The best performance on this chart, or null: scores from before replays leave none behind.
  async shadow(info, level, notes) {
    try {
      const kept = await this.vault.bestReplay(scoreKey(info, level), level, 'standard');
      const replay = kept && decode(kept.bytes);
      return replay && matches(replay, notes) ? new Ghost(replay, notes) : null;
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  // Starts a marathon or an endless run and says which piece opens it.
  startRun(info, level, how) {
    const { run: kind } = modeFor(how.mode);
    how.run = new Run({ kind, id: how.set, level });
    if (kind === 'marathon') return this.songs.find((s) => s.id === marathonFor(how.set).songs[0]);
    how.order = new Endless(this.songs.filter((s) => s.shelf !== 'yours'), { level });
    how.order.recent.push(info.id);
    how.order.count = 1;
    return info;
  }

  nextPiece({ run, order }) {
    if (order) return order.next();
    return run.next ? this.songs.find((s) => s.id === run.next) ?? null : null;
  }

  // Takes in a finished (or fallen) performance and describes it for the results screen.
  conclude({ session, info, level, how, summary, auto = false }) {
    const { store } = this;
    const { mode, song } = session;
    const key = scoreKey(info, level);
    const category = auto || how.replay || how.practice ? null : mode.category ?? (mode.run ? 'standard' : null);
    const insight = analyse(session.log, session.notes, song, { windows: session.judge.windows });
    const outcome = {
      info, level, mode, summary, category, insight, events: session.log, notes: session.notes, song,
      had: category ? store.bestFor(key, level, category) : null,
      previous: history(store, info, level).filter((h) => h.category === category).at(-1) ?? null,
      best: false, replay: null, gains: null, run: how.run ?? null, duel: how.duel ?? null, ghost: session.ghost?.summary ?? null,
    };
    if (how.replay) return outcome;
    outcome.replay = session.replay({ look: store.look });
    if (category && !summary.fell) outcome.best = store.record(key, level, summary, category);
    if (!auto) {
      store.played(info.id, level);
      outcome.gains = recordPerformance(store, {
        entry: info, level, mode, summary, insight, seconds: Math.min(session.reached, song.duration), songs: this.songs, auto,
      });
    }
    if (category) {
      const { score, accuracy } = summary;
      outcome.kept = Promise.resolve()
        .then(() => this.vault.putReplay({ key, song: info.id, mode: mode.id, level, category, score, accuracy, date: outcome.replay.date, bytes: encode(outcome.replay) }))
        .catch((error) => {
          console.error(error);
          return null;
        });
    }
    return outcome;
  }

  // A run left between two pieces has nothing new to take in, only what it came to.
  empty({ info, level, how, summary, song }) {
    return {
      info, level, mode: modeFor(how.mode), summary, category: null, insight: null, events: [], notes: song.charts[level].notes, song,
      had: null, previous: null, best: false, replay: null, gains: null, run: how.run, duel: null, ghost: null,
    };
  }

  // Time spent practising counts as time played, and as nothing else.
  practised({ session, info, level }) {
    const { from, to, rate } = session.practice;
    recordPerformance(this.store, {
      entry: info, level, mode: session.mode, summary: session.summary(), seconds: (session.passes * (to - from)) / rate, songs: this.songs,
    });
  }
}

// Clicks on the beat while practising, each placed on the audio clock.
export class Metronome {
  constructor(engine) {
    this.engine = engine;
    this.next = 0;
  }

  rewind(session) {
    const from = session.practice ? session.practice.from - 0.01 : 0;
    this.next = session.song.beats.findIndex(([time]) => time >= from);
    if (this.next < 0) this.next = session.song.beats.length;
  }

  update(session) {
    const { beats } = session.song;
    const now = this.engine.ctx.currentTime;
    while (this.next < beats.length) {
      const [time, first] = beats[this.next];
      const at = session.transport.audioTimeOf(time);
      if (time > (session.practice?.to ?? Infinity) || at > now + 0.15) break;
      if (at > now) this.engine.effect(first ? 'downbeat' : 'beat', { at, level: first ? 0.6 : 0.42 });
      this.next += 1;
    }
  }
}
