import { Transport } from '../audio/timeline.js';
import { Judge } from './judge.js';
import { Score } from './score.js';

const COUNT = 3;
const REWIND = 1.6;
const LEVEL = { perfect: 1, great: 0.95, good: 0.82 };
const LATE = 0.04;    // sound this far behind a press is heard as a second, trailing note
const AHEAD = 0.25;
const LENIENCY = { easy: 1.35, normal: 1.15, hard: 1 };

// One performance of one chart: joins transport, judge, score and sound.
export class Session {
  constructor({ engine, song, level, clips, settings, auto = false }) {
    this.engine = engine;
    this.song = song;
    this.level = level;
    this.clips = clips;
    this.settings = settings;
    this.auto = auto;
    this.notes = song.charts[level].notes;
    this.transport = new Transport(engine.clock);
    this.judge = new Judge(this.notes, { leniency: LENIENCY[level] });
    this.score = new Score(this.notes.length);
    this.voices = new Map();
    this.pending = [];
    this.phase = 'waiting';
    this.count = 0;
    this.cursor = 0;
    this.voiced = 0;
    // A closing hold may outlast the written ending; give it time to complete.
    this.end = Math.max(song.duration, ...this.notes.map((n) => n.time + n.duration + 0.2));
    this.listeners = { judged: () => {}, count: () => {}, finished: () => {} };
    this.beat0 = song.melody[0].time;
    this.lift = [];
  }

  on(name, fn) {
    this.listeners[name] = fn;
    return this;
  }

  // Three pulses, spaced as the music will move, lead into the first beat.
  begin() {
    const { ctx } = this.engine;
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
    this.phase = 'playing';
  }

  play(at, from, fade) {
    const { engine, song } = this;
    engine.startBacking(this.clips.backing, at, from, fade, song.recording ? engine.finished : engine.music);
  }

  // How much later than the clock says the music reaches the player, in seconds.
  get offset() {
    return this.settings.offset / 1000;
  }

  // What the player hears at a page timestamp, with their calibration applied.
  judgedTime(pageMs) {
    return this.transport.heardAt(pageMs) - this.offset - this.settings.habit / 1000;
  }

  // How far a sound made by an exact press would trail the same note in the accompaniment.
  get trail() {
    return this.engine.clock.latency + this.offset;
  }

  press(lane, pageMs) {
    if (this.phase !== 'playing') return [];
    const events = this.judge.press(lane, this.judgedTime(pageMs));
    this.handle(events, lane);
    return events;
  }

  release(lane, pageMs) {
    if (this.phase !== 'playing') return;
    this.handle(this.judge.release(lane, this.judgedTime(pageMs)), lane);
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
    const time = this.transport.heardAt(pageMs) - this.offset;
    if (this.phase !== 'playing') return time + lead;
    if (this.auto) this.perform(time + lead);
    else if (this.trail > LATE) this.soundAhead();
    this.handle(this.judge.advance(this.judgedTime(pageMs)), -1);
    while (this.pulses.length && time >= this.pulses[0].song) this.listeners.count(this.pulses.shift().left);
    if (Math.min(time, time + this.offset) >= this.end) {
      this.phase = 'done';
      this.listeners.finished(this.score.summary());
    }
    return time + lead;
  }

  handle(events, lane) {
    for (const event of events) {
      this.score.apply(event);
      if (event.type === 'hit') {
        if (!this.voices.has(event.index)) this.sound(event);
        if (!event.note.duration) this.voices.delete(event.index);
      } else if (event.type === 'holdEnd' || event.type === 'miss') this.letGo(event);
      else if (event.type === 'stray') this.engine.effect(`contact${lane}`, { level: 0.35 });
      this.listeners.judged(event);
    }
  }

  // When sound reaches the player late, answering a press would put the note behind the music.
  // Notes are then started on time, and one that turns out to be missed is damped.
  soundAhead() {
    const now = this.transport.songTimeAt(this.engine.ctx.currentTime);
    while (this.voiced < this.notes.length && this.notes[this.voiced].time < now + AHEAD) {
      const index = this.voiced;
      const note = this.notes[index];
      this.voiced += 1;
      if (note.time > now - 0.02 && this.judge.isWaiting(index) && !this.voices.has(index)) this.sound({ index, note, grade: 'perfect' }, true);
    }
  }

  // A press sounds its own note at once; the rest of its phrase follows in musical time.
  // In a recording every note is already there, so a press only lights it.
  sound({ index, note, grade }, scheduled = false) {
    if (this.song.recording) return;
    const press = this.engine.ctx.currentTime + Math.max(-this.trail, 0);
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
    this.handle(this.judge.suspend(at - this.offset), -1);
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
    const from = Math.max(this.transport.held - REWIND, this.transport.held < 0 ? this.transport.held : 0);
    const at = this.engine.ctx.currentTime + 0.45;
    this.transport.start(at, from);
    this.play(at, from, 0.5);
    this.pulses = this.pulses.filter((p) => p.song > from);
    for (const p of this.pulses) this.engine.effect('count', { at: this.transport.audioTimeOf(p.song), level: 0.9 });
    this.voiced = this.auto ? this.cursor : 0;
    this.phase = 'playing';
  }

  stop() {
    this.phase = 'stopped';
    this.transport.running = false;
    this.engine.stopBacking(0.25);
    this.engine.silence(0.25);
  }

  // Plays the chart by itself: used for demonstrations and automated checks.
  perform(time) {
    const act = this.performed ||= { press: () => {}, release: () => {} };
    // With no hands to wait for, notes can be scheduled exactly instead of answering a press.
    this.voiced = Math.max(this.voiced, this.cursor);
    while (this.voiced < this.notes.length && this.notes[this.voiced].time < time + this.offset + 0.3) {
      this.sound({ index: this.voiced, note: this.notes[this.voiced], grade: 'perfect' }, true);
      this.voiced += 1;
    }
    while (this.lift.length && time >= this.lift[0].at) {
      const { lane } = this.lift.shift();
      this.handle(this.judge.release(lane, time), lane);
      act.release(lane);
    }
    while (this.cursor < this.notes.length && time >= this.notes[this.cursor].time - 0.008) {
      const note = this.notes[this.cursor];
      this.cursor += 1;
      act.press(note.lane);
      this.handle(this.judge.press(note.lane, note.time), note.lane);
      this.lift.push({ lane: note.lane, at: note.time + Math.max(note.duration, 0.09) });
      this.lift.sort((a, b) => a.at - b.at);
    }
  }
}
