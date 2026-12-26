import { h, keyName } from './dom.js';
import '../styles/hud.css';

// The first lesson: a real playfield on which every light waits at its ring until it is
// answered. new Teach(shell, { onDone }); shell.open('teach', { then }) replaces the default
// way out, which is back to where the player came from.

const ARROWS = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3 };
const TONES = [1, 9 / 8, 5 / 4, 3 / 2];
const NTH = ['first', 'second', 'third', 'fourth'];
const EARLY = 0.3;        // seconds before its ring that a light can already be taken
const TOGETHER = 350;     // milliseconds two presses may be apart and still be one chord
const LOOSE = 0.2;        // a hold let go this close to its end still counts
const ANSWER = 1700;      // how long an answer is left standing before the next request
const KINDS = ['tap', 'chord', 'hold', 'glide'];

const at = (kind, time, lanes, duration = 0) => ({ kind, time, lanes, duration });
const run = (time, lanes) => lanes.map((lane, i) => ({ ...at('glide', time + i * 0.35, [lane]), run: time }));
const MOMENTS = [
  at('tap', 3.2, [1]), at('tap', 5.8, [2]), at('tap', 8.4, [0]),
  at('chord', 12.4, [1, 2]), at('chord', 15.4, [0, 3]),
  at('hold', 19, [1], 1.6), at('hold', 23.2, [2], 1.6),
  ...run(27.6, [0, 1, 2, 3]), ...run(31.4, [3, 2, 1, 0]),
  at('all', 35, [0]), at('all', 35.6, [1]), at('all', 36.2, [2]), at('all', 36.8, [3]), at('all', 37.8, [0, 3]), at('all', 39.2, [1], 1.2),
];

const YES = {
  tap: ['yes.', 'that is a tap.'],
  chord: ['together.', 'two lights at once are a chord.'],
  hold: ['held to the end.', 'the longer the light, the longer you hold.'],
  glide: ['smooth.', 'leaning lights run on as a glide.'],
};

// What the stage needs to draw it: a chart, who is waiting, and where the clock stands.
class Lesson {
  constructor(clock) {
    this.level = 'normal';
    this.mode = { layout: 'lanes' };
    this.notes = [];
    this.moments = MOMENTS.map((moment) => {
      const first = this.notes.length;
      moment.lanes.forEach((lane, i) => {
        this.notes.push({
          index: first + i, time: moment.time, lane, duration: moment.duration,
          glide: moment.run ?? 0, chord: moment.lanes.length > 1 ? moment.time : 0, tones: [0],
          partner: moment.lanes.length > 1 ? first + 1 - i : -1,
        });
      });
      return { ...moment, notes: this.notes.slice(first), pressed: [] };
    });
    this.song = { duration: 42, melody: [{ midi: 64 }], pulses: [] };
    this.state = new Uint8Array(this.notes.length);
    this.judge = { isWaiting: (i) => this.state[i] === 0, isHolding: (i) => this.state[i] === 1 };
    this.score = { combo: 0 };
    this.clock = clock;
    this.time = 0;
    this.next = 0;
  }

  get now() {
    return this.moments[this.next] ?? null;
  }

  update(ms) {
    const dt = Math.min(Math.max(ms - (this.last ?? ms), 0) / 1000, 0.05);
    this.last = ms;
    this.clock(dt);
    return this.time;
  }
}

export class Teach {
  constructor(shell, { onDone } = {}) {
    this.shell = shell;
    this.onDone = onDone;
    this.active = false;
    this.pointers = new Map();
    this.keys = new Map();
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.ask = h('p.teach-ask');
    this.more = h('p.teach-more');
    this.answer = h('p.teach-answer');
    this.kinds = KINDS.map((kind) => h('li', kind));
    this.skip = h('button.quiet.teach-skip', { type: 'button', onclick: () => this.leave(true) }, 'skip');
    this.done = h('button.pill.primary.teach-done', { type: 'button', hidden: true, onclick: () => this.leave(false) }, h('span.pill-label', 'done'));
    this.pad = h('div.teach-field', { 'aria-hidden': 'true' });
    this.pad.addEventListener('pointerdown', (e) => this.pointerDown(e));
    this.pad.addEventListener('pointermove', (e) => this.pointerMove(e));
    for (const type of ['pointerup', 'pointercancel']) this.pad.addEventListener(type, (e) => this.pointerUp(e));
    this.node = h('section.screen.teach', { 'aria-label': 'first lesson' },
      this.pad,
      h('div.teach-words', h('h2.teach-name', 'a first lesson'), this.ask, this.more, this.answer),
      h('ol.teach-kinds', this.kinds),
      this.skip, this.done);
    this.onKeyUp = (e) => this.keyUp(e);
    this.onResize = () => this.place(this.shell.stage);
    // Whichever way the screen is left, the listeners and the preview go with it.
    new MutationObserver(() => !this.node.classList.contains('on') && this.hide())
      .observe(this.node, { attributes: true, attributeFilter: ['class'] });
  }

  show({ then = null } = {}) {
    this.then = then;
    if (this.active) return;
    this.active = true;
    this.session = new Lesson((dt) => this.tick(dt));
    this.holding = null;
    this.finished = false;
    this.pointers.clear();
    this.keys.clear();
    this.quiet = 0;
    this.shownKind = null;
    this.asked = null;
    this.done.hidden = true;
    this.skip.hidden = false;
    this.answer.textContent = '';
    this.kinds.forEach((li) => li.removeAttribute('class'));
    this.write('four keys, and lights on their way to them', 'every light waits for you. take your time.');
    this.introUntil = 1.9;
    this.shell.engine.wake().catch(() => {});
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
  }

  hide() {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.releaseAll();
    this.shell.stage.preview(null);
  }

  place(stage) {
    if (!this.active) return;
    const { left: x, top: y, width: w, height: h_ } = this.pad.getBoundingClientRect();
    this.box = { x, y, w, h: h_ };
    stage.preview(this.box, this.session);
  }

  // Leaving early or at the end. Skipping leaves the short introduction for the first piece.
  leave(skipped) {
    const { store } = this.shell;
    if (!store.taught.includes('lesson')) store.taught.push('lesson');
    if (!skipped) store.introduced = true;
    store.save();
    const { then } = this;
    this.hide();
    if (this.onDone) this.onDone({ skipped, then });
    else {
      this.shell.back();
      then?.();
    }
  }

  write(ask, more = '') {
    if (this.ask.textContent === ask && this.more.textContent === more) return;
    this.ask.textContent = ask;
    this.more.textContent = more;
    this.shell.say(more ? `${ask}. ${more}` : ask);
  }

  say(text) {
    this.answer.textContent = text;
    this.answer.classList.remove('fresh');
    // Restarting the fade needs the class to have left the page first.
    void this.answer.offsetWidth;
    this.answer.classList.add('fresh');
    this.shell.say(text);
  }

  name(lane) {
    return keyName(this.shell.store.settings.keys[lane]);
  }

  // The request for whatever comes next, in the words of keys or of fingers.
  request(moment) {
    const { touch } = this;
    const [a, b] = moment.lanes;
    if (moment.kind === 'tap') return [touch ? 'tap the key as its light meets the ring' : `press ${this.name(a)} as the light meets its ring`, ''];
    if (moment.kind === 'chord') return [touch ? 'tap both keys together' : `press ${this.name(a)} and ${this.name(b)} together`, 'two fingers, one moment'];
    if (moment.kind === 'hold') return [touch ? 'touch the key and keep your finger down' : `press ${this.name(a)} and keep it down`, 'let go when the light runs out'];
    if (moment.kind === 'glide') {
      const lanes = this.session.moments.filter((m) => m.run === moment.run).map((m) => this.name(m.lanes[0]));
      return [touch ? 'slide your finger across the keys' : `press ${lanes.slice(0, 3).join(', ')} and ${lanes[3]} in turn`, 'these lights lean toward the next'];
    }
    return ['now all together', 'the lights will still wait'];
  }

  tick(dt) {
    const lesson = this.session;
    const moment = lesson.now;
    if (this.holding) {
      const end = this.holding.time + this.holding.duration;
      lesson.time = Math.min(lesson.time + dt, end);
      if (lesson.time >= end) this.carried();
    } else lesson.time = moment ? Math.min(lesson.time + dt, moment.time) : lesson.time + dt;
    this.introUntil -= dt;
    this.quiet -= dt;
    if (this.introUntil > 0 || this.quiet > 0 || this.finished) return;
    const coming = this.holding ?? lesson.now;
    if (!coming) {
      if (lesson.time > lesson.moments.at(-1).time + 0.8) this.complete();
      return;
    }
    if (coming.kind !== this.shownKind) {
      this.shownKind = coming.kind;
      this.answer.textContent = '';
      this.kinds.forEach((li, i) => {
        li.className = KINDS[i] === coming.kind ? 'now' : (i < KINDS.indexOf(coming.kind) || coming.kind === 'all') ? 'past' : '';
      });
    }
    // Worded once for each light, and again if the hands change from keys to fingers.
    if (coming === this.asked && this.touch === this.askedTouch) return;
    this.asked = coming;
    this.askedTouch = this.touch;
    this.write(...this.request(coming));
  }

  complete() {
    this.finished = true;
    this.kinds.forEach((li) => { li.className = 'past'; });
    this.answer.textContent = '';
    this.write('that is everything', 'the rest is music.');
    this.skip.hidden = true;
    this.done.hidden = false;
    this.done.focus({ focusVisible: false });
    this.shell.sound('unlock', { level: 0.4 });
  }

  press(lane) {
    const { stage } = this.shell;
    const lesson = this.session;
    stage.pressKey(lane);
    this.shell.sound(`contact${lane}`, { level: 0.35 });
    const moment = lesson.now;
    if (!moment || this.holding) return;
    moment.pressed[lane] = performance.now();
    if (lesson.time < moment.time - EARLY) {
      if (lesson.time > moment.time - 1.4) this.say('wait for the light to reach its ring.');
      return;
    }
    if (!moment.lanes.includes(lane)) {
      const over = moment.lanes[0];
      this.say(this.touch ? `the light is over the ${NTH[over]} key.` : `the light is over ${this.name(over)}.`);
      return;
    }
    const down = this.held();
    const all = moment.lanes.every((l) => down.has(l) || performance.now() - (moment.pressed[l] ?? -Infinity) < TOGETHER);
    if (!all) {
      this.say('one more, at the same time.');
      return;
    }
    this.take(moment);
  }

  take(moment) {
    const lesson = this.session;
    for (const note of moment.notes) {
      lesson.state[note.index] = note.duration ? 1 : 2;
      lesson.score.combo += 1;
      this.shell.stage.judged({ type: 'hit', index: note.index, note, delta: 0, grade: 'perfect' });
      this.shell.sound('bell', { level: 0.22, rate: TONES[note.lane] });
    }
    lesson.next += 1;
    if (moment.duration) {
      this.holding = moment;
      this.say('now hold.');
    } else this.answered(moment);
  }

  carried() {
    const moment = this.holding;
    this.holding = null;
    for (const note of moment.notes) {
      this.session.state[note.index] = 2;
      this.shell.stage.judged({ type: 'holdEnd', index: note.index, note, held: 1, clean: true });
    }
    this.shell.sound('spark', { level: 0.3 });
    this.answered(moment);
  }

  // The first of a kind gets a nod, the last of it gets its name.
  answered(moment) {
    const words = YES[moment.kind];
    if (!words) return;
    const last = this.session.now?.kind !== moment.kind;
    this.say(words[last ? 1 : 0]);
    if (last) this.quiet = ANSWER / 1000;
  }

  // Let go too soon: the light goes back to its ring and waits again.
  dropped() {
    const lesson = this.session;
    const moment = this.holding;
    this.holding = null;
    for (const note of moment.notes) lesson.state[note.index] = 0;
    lesson.next -= 1;
    lesson.time = moment.time;
    lesson.score.combo = 0;
    moment.pressed = [];
    this.say('keep it down until the light runs out.');
  }

  held() {
    return new Set([...this.keys.values(), ...this.pointers.values()]);
  }

  lift(lane) {
    if (this.held().has(lane)) return;
    this.shell.stage.releaseKey(lane);
    const moment = this.holding;
    if (!moment?.lanes.includes(lane)) return;
    if (this.session.time >= moment.time + moment.duration - LOOSE) this.carried();
    else this.dropped();
  }

  releaseAll() {
    const lanes = this.held();
    this.keys.clear();
    this.pointers.clear();
    lanes.forEach((lane) => this.shell.stage.releaseKey(lane));
  }

  laneForKey(code) {
    const own = this.shell.store.settings.keys.indexOf(code);
    return own >= 0 ? own : (ARROWS[code] ?? -1);
  }

  keyDown(event) {
    if (!this.active) return false;
    if (event.code === 'Escape') {
      event.preventDefault();
      this.leave(!this.finished);
      return true;
    }
    const lane = this.laneForKey(event.code);
    if (lane < 0 || event.metaKey || event.ctrlKey || event.altKey) return false;
    event.preventDefault();
    if (event.repeat) return true;
    this.touch = false;
    this.keys.set(event.code, lane);
    this.press(lane);
    return true;
  }

  keyUp(event) {
    const lane = this.keys.get(event.code);
    if (lane === undefined) return;
    this.keys.delete(event.code);
    this.lift(lane);
  }

  // The key under a finger: whichever stands nearest across.
  laneAt(x) {
    const { keys } = this.shell.stage;
    let best = 0;
    for (let i = 1; i < 4; i += 1) if (Math.abs(keys[i].x.value - x) < Math.abs(keys[best].x.value - x)) best = i;
    return Math.abs(keys[best].x.value - x) < this.shell.stage.board.pitch * 0.75 ? best : -1;
  }

  pointerDown(event) {
    if (!this.active || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const lane = this.laneAt(event.clientX);
    if (lane < 0) return;
    event.preventDefault();
    this.touch = event.pointerType !== 'mouse';
    this.pointers.set(event.pointerId, lane);
    this.press(lane);
  }

  // As in play, a finger only sounds the next key by sliding where the lights lean.
  pointerMove(event) {
    const from = this.pointers.get(event.pointerId);
    if (from === undefined || this.session.now?.kind !== 'glide') return;
    const lane = this.laneAt(event.clientX);
    if (lane < 0 || lane === from || !this.session.now.lanes.includes(lane)) return;
    if (this.session.time < this.session.now.time - EARLY) return;
    this.pointers.set(event.pointerId, lane);
    this.lift(from);
    this.press(lane);
  }

  pointerUp(event) {
    const lane = this.pointers.get(event.pointerId);
    if (lane === undefined) return;
    this.pointers.delete(event.pointerId);
    this.lift(lane);
  }
}
