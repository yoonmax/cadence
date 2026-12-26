import { Transport } from '../audio/timeline.js';
import { modeFor } from './modes.js';
import {
  END, PRESS, REASONS, RELEASE, SUSPEND, TICKS, Recorder, ReplayError, fingerprint, judgeEntry, judgeFor, matches, quantise, simulate,
} from './replay.js';
import { Health, Score, summarise, tally } from './score.js';

const COUNT = 3;
const REWIND = 1.6;
const LEVEL = { perfect: 1, great: 0.95, good: 0.82 };
const LATE = 0.04;    // sound this far behind a press is heard as a second, trailing note
const AHEAD = 0.25;
const TURN = 0.45;    // the breath between one pass of a loop and the next
const BREAK = 20;     // losing a combo at least this long is worth saying
const JOINED = 4;     // seconds a lane stays the player's after they touch it while it plays itself
const YIELD = 0.6;    // and how much of the good window the performer then waits for them
const NOBODY = { press: () => {}, release: () => {} };
const isMilestone = (combo) => combo === 25 || combo === 50 || combo === 100 || (combo > 0 && combo % 250 === 0);

// One performance of one chart: joins transport, judge, score and sound.
// `replay` performs a decoded recording instead of listening to the player.
// `practice` = { from, to, rate, clip } loops that stretch of the song; `clip` is the
// accompaniment already slowed to `rate`.
export class Session {
  constructor({ engine, song, level, clips, settings, auto = false, mode = modeFor('standard'), replay = null, practice = null }) {
    this.engine = engine;
    this.song = song;
    this.level = level;
    this.clips = clips;
    this.settings = settings;
    this.playback = replay;
    this.practice = replay ? null : practice;
    this.mode = replay ? modeFor(replay.mode) : mode;
    this.auto = !replay && (auto || this.mode.auto);
    this.notes = song.charts[level].notes;
    if (replay && (replay.song !== song.id || replay.level !== level || !matches(replay, this.notes))) {
      throw new ReplayError('this replay was made for a different version of the piece');
    }
    this.rate = this.practice?.rate ?? 1;
    if (this.rate !== 1 && !this.practice.clip) throw new Error('practice at another speed needs a clip made for it');
    this.backing = this.practice?.clip ?? clips.backing;
    this.transport = new Transport(engine.clock);
    if (this.rate !== 1) this.transport.rate = this.rate;
    this.print = fingerprint(this.notes);
    // The part of the chart in play, as note indexes.
    this.first = 0;
    this.last = this.notes.length;
    if (this.practice) {
      const after = (time) => {
        const i = this.notes.findIndex((n) => n.time >= time);
        return i < 0 ? this.notes.length : i;
      };
      this.first = after(this.practice.from);
      this.last = Math.max(after(this.practice.to), this.first);
    }
    // What the recorded hands did, so their notes can be laid down exactly on time.
    if (replay) this.hits = simulate(replay, this.notes).events.filter((e) => e.type === 'hit');
    this.voices = new Map();
    this.pulses = [];
    this.phase = 'waiting';
    this.count = 0;
    this.passes = 0;
    this.reached = 0;
    // A closing hold may outlast the written ending; give it time to complete.
    this.end = Math.max(song.duration, ...this.notes.map((n) => n.time + n.duration + 0.2));
    this.listeners = {
      judged: () => {}, count: () => {}, finished: () => {}, health: () => {}, fell: () => {}, loop: () => {}, milestone: () => {}, broken: () => {},
    };
    this.beat0 = song.melody[0].time;
    this.reset();
    if (this.practice) {
      const { good } = this.judge.windows;
      this.passEnd = this.practice.to;
      for (let i = this.first; i < this.last; i += 1) {
        this.passEnd = Math.max(this.passEnd, this.notes[i].time + Math.max(this.notes[i].duration, good) + 0.05);
      }
    }
  }

  // Everything that starts again with each pass of a loop.
  reset() {
    this.judge = judgeFor(this.notes, this.level, this.mode, this.rate, { first: this.first, end: this.last });
    this.score = new Score(Math.max(this.last - this.first, 1));
    this.vitals = this.mode.health ? new Health() : null;
    this.recorder = new Recorder();
    this.log = [];                               // every judged event, with `at`
    this.cursor = this.first;                    // next note the performer plays
    this.voiced = this.first;                    // next note to be sounded ahead of time
    this.lift = [];
    this.down = [false, false, false, false];    // keys the recording holds down
    this.mine = [-1, -1, -1, -1];                // holds the performer is sustaining
    this.joined = [-Infinity, -Infinity, -Infinity, -Infinity];
    this.next = 0;                               // next entry of a replay
    this.heard = 0;                              // next replayed hit to sound
  }

  on(name, fn) {
    this.listeners[name] = fn;
    return this;
  }

  get health() {
    return this.vitals ? this.vitals.value : 1;
  }

  summary() {
    return summarise(this.score, this.vitals);
  }

  // The recording of this performance, ready for `encode`.
  replay({ look = null, date = Date.now() } = {}) {
    if (this.playback) return this.playback;
    const { mode } = this;
    return this.recorder.replay({
      song: this.song.id,
      level: this.level,
      mode: mode.id,
      // Pieces of a marathon or an endless run are ordinary performances.
      category: mode.category ?? (mode.run ? 'standard' : null),
      fingerprint: this.print,
      date,
      summary: this.summary(),
      look,
    });
  }

  // Three pulses, spaced as the music will move, lead into the first beat.
  begin() {
    const { ctx } = this.engine;
    if (this.practice) {
      this.startPass(ctx.currentTime + 0.35);
    } else {
      const pulse = this.song.countPulse;
      const first = ctx.currentTime + 0.35;
      const zero = first + COUNT * pulse - this.beat0;
      this.transport.start(zero, 0);
      this.play(zero, 0);
      this.pulses = [];
      for (let i = 0; i < COUNT; i += 1) {
        const at = first + i * pulse;
        this.engine.effect('count', { at, level: 0.9 });
        this.pulses.push({ song: at - zero, left: COUNT - i });
      }
    }
    this.phase = 'playing';
  }

  // Takes a recording up partway: all that came before is counted, unheard and unseen.
  join(from) {
    const { listeners } = this;
    const at = this.engine.ctx.currentTime + 0.35;
    this.phase = 'playing';
    this.transport.start(at, from);
    this.listeners = Object.fromEntries(Object.keys(listeners).map((name) => [name, () => {}]));
    this.silent = true;
    const heard = this.hits.findIndex((e) => e.at >= from);
    this.heard = heard < 0 ? this.hits.length : heard;
    this.follow(from);
    this.voices.clear();
    this.silent = false;
    this.listeners = listeners;
    this.play(at, from, 0.4);
  }

  // One bar of lead-in, then the chosen stretch.
  startPass(at) {
    const pulse = this.song.countPulse;
    const lead = this.practice.from - COUNT * pulse;
    this.transport.start(at, lead);
    this.play(at, lead, 0.25);
    this.pulses = [];
    for (let i = 0; i < COUNT; i += 1) {
      const song = lead + i * pulse;
      this.engine.effect('count', { at: this.transport.audioTimeOf(song), level: 0.9 });
      this.pulses.push({ song, left: COUNT - i });
    }
  }

  play(at, from, fade) {
    const { engine, song } = this;
    engine.startBacking(this.backing, at, from, fade, song.recording ? engine.finished : engine.music, this.rate);
  }

  // How much later than the clock says the music reaches the player, in seconds.
  get offset() {
    return this.settings.offset / 1000;
  }

  // What the player hears at a page timestamp, with their calibration applied. Both
  // adjustments are real time, so at another speed they cover less of the song.
  judgedTime(pageMs) {
    return this.transport.heardAt(pageMs) - this.offset * this.rate - (this.settings.habit / 1000) * this.rate;
  }

  // How far a sound made by an exact press would trail the same note in the accompaniment.
  get trail() {
    return this.engine.clock.latency + this.offset;
  }

  press(lane, pageMs) {
    if (this.phase !== 'playing' || this.playback) return [];
    const time = quantise(this.judgedTime(pageMs));
    if (this.auto) {
      this.joined[lane] = time + JOINED * this.rate;
      // The performer is sustaining this key; a hand joining in must not cut it short.
      if (this.sustaining(lane)) {
        this.engine.effect(`contact${lane}`, { level: 0.35 });
        return [];
      }
    }
    this.down[lane] = true;
    return this.input(PRESS, lane, time);
  }

  release(lane, pageMs) {
    if (this.phase !== 'playing' || this.playback || this.sustaining(lane)) return;
    const time = quantise(this.judgedTime(pageMs));
    // A key let go after a pause holds nothing and is not recorded.
    if (!this.down[lane] && this.judge.holding[lane] < 0) this.advance(time);
    else {
      this.down[lane] = false;
      this.input(RELEASE, lane, time);
    }
  }

  sustaining(lane) {
    return this.mine[lane] >= 0 && this.judge.holding[lane] === this.mine[lane];
  }

  // One recorded action: into the log, then to the judge, with the very same time.
  input(kind, lane, time) {
    this.recorder.add(kind, lane, time);
    this.reached = Math.max(this.reached, time);
    const events = judgeEntry(this.judge, kind, lane, time);
    this.handle(events, lane, time);
    return events;
  }

  // Time passing is only recorded when it decided something.
  advance(time) {
    this.reached = Math.max(this.reached, time);
    const events = this.judge.advance(time);
    if (!events.length) return;
    this.recorder.tick(time);
    this.handle(events, -1, time);
  }

  canSlide(lane, pageMs) {
    const time = this.judgedTime(pageMs);
    const index = this.judge.candidate(lane, time);
    return index >= 0 && Boolean(this.notes[index].glide) && time - this.notes[index].time > -this.judge.windows.great;
  }

  // Runs once per frame. Returns the song position to draw, so that a note meets its ring
  // when its press is due: `lead` seconds ahead, because the picture reaches the eye that
  // long after it is drawn. Judging never uses the lead.
  update(pageMs, lead = 0) {
    const late = this.offset * this.rate;
    const time = this.transport.heardAt(pageMs) - late;
    const drawn = time + lead * this.rate;
    if (this.phase !== 'playing') return drawn;
    const judged = quantise(this.judgedTime(pageMs));
    if (this.playback) this.follow(drawn);
    else {
      if (this.auto) this.perform(drawn);
      else if (this.trail > LATE) this.soundAhead();
      if (this.phase === 'playing') this.advance(judged);
    }
    while (this.pulses.length && time >= this.pulses[0].song) this.listeners.count(this.pulses.shift().left);
    if (this.phase !== 'playing') return drawn;
    const passed = Math.min(time, time + late);
    if (this.practice) {
      if (passed >= this.passEnd) this.turn();
    } else if (passed >= this.end) {
      if (this.playback) this.follow(Infinity);
      if (this.phase === 'playing') this.finish(judged);
    }
    return drawn;
  }

  finish(time) {
    this.phase = 'done';
    this.recorder.end(time, 'finished');
    this.listeners.finished(this.summary());
  }

  fall(time) {
    this.phase = 'fell';
    this.recorder.end(time, 'fell');
    // The picture holds where the run ended while the music dies away.
    this.transport.pause();
    this.engine.stopBacking(1.2);
    this.engine.silence(1.2);
    this.voices.clear();
    this.listeners.fell(this.summary());
  }

  // The end of one pass of a loop: every note is accounted for, then it starts over.
  turn() {
    this.advance(quantise(this.passEnd));
    if (this.phase !== 'playing') return;
    this.passes += 1;
    const { from, to } = this.practice;
    const pass = { number: this.passes, from, to, summary: this.summary(), events: this.log };
    this.engine.silence(0.2);
    this.voices.clear();
    this.reset();
    this.startPass(this.engine.ctx.currentTime + TURN);
    this.listeners.loop(pass);
  }

  handle(events, lane, time) {
    if (!events.length) return;
    const { score, vitals } = this;
    if (vitals && events.length > 1) this.judge.order(events, time);
    const before = vitals?.units;
    for (const event of events) {
      const combo = score.combo;
      if (!tally(score, vitals, event)) break;
      event.at = time;
      this.log.push(event);
      if (event.type === 'hit') {
        if (!this.voices.has(event.index)) this.sound(event);
        if (!event.note.duration) this.voices.delete(event.index);
      } else if (event.type === 'holdEnd' || event.type === 'miss') this.letGo(event);
      else if (event.type === 'stray') this.engine.effect(`contact${lane}`, { level: 0.35 });
      this.listeners.judged(event);
      if (score.combo > combo && isMilestone(score.combo)) this.listeners.milestone(score.combo);
      else if (score.combo === 0 && combo >= BREAK) this.listeners.broken(combo);
    }
    if (vitals && vitals.units !== before) {
      this.listeners.health(vitals.value);
      if (vitals.fallen && this.phase !== 'fell') this.fall(time);
    }
  }

  // When sound reaches the player late, answering a press would put the note behind the music.
  // Notes are then started on time, and one that turns out to be missed is damped.
  soundAhead() {
    const now = this.transport.songTimeAt(this.engine.ctx.currentTime);
    while (this.voiced < this.last && this.notes[this.voiced].time < now + AHEAD * this.rate) {
      const index = this.voiced;
      const note = this.notes[index];
      this.voiced += 1;
      if (note.time > now - 0.02 * this.rate && this.judge.isWaiting(index) && !this.voices.has(index)) this.sound({ index, note, grade: 'perfect' }, true);
    }
  }

  // A press sounds its own note at once; the rest of its phrase follows in musical time.
  // In a recording every note is already there, so a press only lights it.
  sound({ index, note, grade }, scheduled = false, press = this.engine.ctx.currentTime + Math.max(-this.trail, 0)) {
    if (this.song.recording || this.silent) return;
    const mine = [];
    const level = LEVEL[grade];
    for (const id of note.tones) {
      const tone = this.song.melody[id];
      const struck = tone.time - note.time < 0.03;
      const at = struck && !scheduled ? press : this.transport.audioTimeOf(tone.time);
      const until = this.transport.audioTimeOf(tone.time + tone.ring);
      mine.push(this.engine.playTone(this.clips.piano, tone, {
        at, until, level, bright: struck && grade === 'perfect' ? 0.09 : 0,
      }));
    }
    this.voices.set(index, mine);
  }

  letGo({ index, clean = false }) {
    const mine = this.voices.get(index);
    this.voices.delete(index);
    if (!clean && mine) mine.forEach((voice) => this.engine.voices.has(voice) && this.engine.release(voice));
  }

  pause(pageMs = performance.now()) {
    if (this.phase !== 'playing') return;
    const at = this.transport.pause(pageMs);
    if (!this.playback) {
      this.down.fill(false);
      this.input(SUSPEND, 0, quantise(at - this.offset * this.rate));
    }
    this.engine.stopBacking(0.15);
    this.engine.silence(0.15);
    this.voices.clear();
    this.phase = 'paused';
  }

  // Picks the music up slightly before the pause so hands can find the pulse again.
  resume() {
    if (this.phase !== 'paused') return;
    this.engine.clock.reset();
    this.engine.clock.sample();
    const { held } = this.transport;
    const from = Math.max(held - REWIND * this.rate, held < 0 ? held : 0);
    const at = this.engine.ctx.currentTime + 0.45;
    this.transport.start(at, from);
    this.play(at, from, 0.5);
    this.pulses = this.pulses.filter((p) => p.song > from);
    for (const p of this.pulses) this.engine.effect('count', { at: this.transport.audioTimeOf(p.song), level: 0.9 });
    this.voiced = this.auto ? this.cursor : this.first;
    if (this.playback) this.heard = this.log.reduce((n, e) => n + (e.type === 'hit' ? 1 : 0), 0);
    this.phase = 'playing';
  }

  stop() {
    this.recorder.end(this.reached, 'stopped');
    this.phase = 'stopped';
    this.transport.running = false;
    this.engine.stopBacking(0.25);
    this.engine.silence(0.25);
  }

  // Plays the chart by itself: used for zen, demonstrations and automated checks. Notes a
  // hand has already taken are left to it.
  perform(time) {
    const act = this.performed ||= { press: () => {}, release: () => {} };
    const { notes, judge, rate } = this;
    if (this.cursor < 0) this.cursor = this.last;
    // With no hands to wait for, notes can be scheduled exactly instead of answering a press.
    this.voiced = Math.max(this.voiced, this.cursor);
    while (this.voiced < this.last && notes[this.voiced].time < time + (this.offset + 0.3) * rate) {
      const index = this.voiced;
      if (judge.isWaiting(index) && !this.voices.has(index)) this.sound({ index, note: notes[index], grade: 'perfect' }, true);
      this.voiced += 1;
    }
    while (this.lift.length && time >= this.lift[0].at) {
      const { lane, index } = this.lift.shift();
      // Another hold on this key is the player's to lift.
      if (judge.holding[lane] >= 0 && judge.holding[lane] !== index) continue;
      this.mine[lane] = -1;
      this.down[lane] = false;
      this.input(RELEASE, lane, quantise(time));
      act.release(lane);
    }
    while (this.cursor < this.last && this.phase === 'playing') {
      const index = this.cursor;
      const note = notes[index];
      const wait = time < this.joined[note.lane] ? YIELD * judge.windows.good : -0.008 * rate;
      if (time < note.time + wait) break;
      this.cursor += 1;
      if (!judge.isWaiting(index)) continue;
      act.press(note.lane);
      this.down[note.lane] = true;
      this.mine[note.lane] = note.duration ? index : -1;
      this.input(PRESS, note.lane, quantise(note.time));
      this.lift.push({ lane: note.lane, index, at: note.time + Math.max(note.duration, 0.09 * rate) });
      this.lift.sort((a, b) => a.at - b.at);
    }
  }

  // Performs a recording up to `now`. Entries are fed at their own times, and the judge is
  // never moved on in between, so it sees exactly what it saw the first time.
  follow(now) {
    const act = this.performed || NOBODY;
    const { entries } = this.playback;
    while (this.heard < this.hits.length && this.hits[this.heard].at < now + AHEAD) {
      const hit = this.hits[this.heard];
      this.heard += 1;
      if (this.judge.isWaiting(hit.index) && !this.voices.has(hit.index)) {
        this.sound(hit, false, this.transport.audioTimeOf(hit.note.time + hit.delta));
      }
    }
    while (this.next < entries.length && this.phase === 'playing' && entries[this.next][2] / TICKS <= now) {
      const [kind, lane, ticks] = entries[this.next];
      const time = ticks / TICKS;
      this.next += 1;
      if (kind === END) {
        if (REASONS[lane] === 'finished') this.handle(this.judge.advance(time), -1, time);
        else if (REASONS[lane] === 'stopped') this.finish(time);
        break;
      }
      if (kind === PRESS) act.press(lane);
      else if (kind === RELEASE) act.release(lane);
      else if (kind === SUSPEND) for (let i = 0; i < 4; i += 1) act.release(i);
      this.handle(judgeEntry(this.judge, kind, lane, time), lane, time);
    }
  }
}
