import { choice, clockTime, dialog, h, slider, toggle } from './dom.js';
import '../styles/hud.css';

const SVG = 'http://www.w3.org/2000/svg';
const BINS = 96;
const GRIP = 24;        // how near a press must be to an end to take hold of it
const SLOWEST = 0.5;

// Where each phrase of a piece begins, with the end of the piece last. A first phrase that
// starts a moment in still begins at the beginning.
export function sections(song) {
  const inside = (song.phrases ?? []).filter((t) => t > 1.5 && t < song.duration - 1);
  return [0, ...inside, song.duration];
}

// The phrases from `from` to `to` seconds, as indexes: first and last, both included.
export function phraseSpan(song, from, to) {
  const edges = sections(song);
  const near = (t) => edges.reduce((best, edge, i) => (Math.abs(edge - t) < Math.abs(edges[best] - t) ? i : best), 0);
  const a = Math.min(near(from), edges.length - 2);
  const b = Math.max(a, Math.min(near(to) - 1, edges.length - 2));
  return [a, b];
}

export function phraseRange(song, from, to) {
  const [a, b] = phraseSpan(song, from, to);
  return a === b ? `phrase ${a + 1}` : `phrases ${a + 1} to ${b + 1}`;
}

// The phrase being played at `time` and the one before it: what "this part" means.
export function around(song, time) {
  const edges = sections(song);
  let i = 0;
  while (i < edges.length - 2 && edges[i + 1] <= time) i += 1;
  return { from: edges[Math.max(i - 1, 0)], to: edges[i + 1] };
}

// Choose a stretch of a piece on its own line of phrases, and how to practise it.
// new Practice(shell, { onStart }); onStart(practice, { entry, level }) with
// practice = { from, to, rate, climb, loops } ready for App.play's `how.practice`.
export class Practice {
  constructor(shell, { onStart } = {}) {
    this.shell = shell;
    this.onStart = onStart;
    this.choice = { rate: 1, climb: false, loops: 0 };
    this.build();
  }

  build() {
    const { store } = this.shell;
    this.heading = h('p.practice-of');
    this.line = document.createElementNS(SVG, 'svg');
    this.line.setAttribute('viewBox', `0 0 ${BINS} 40`);
    this.line.setAttribute('preserveAspectRatio', 'none');
    this.line.setAttribute('aria-hidden', 'true');
    this.band = h('span.band');
    this.ends = ['section starts', 'section ends'].map((name, end) => h('button.end', {
      type: 'button', role: 'slider', 'aria-label': name, onkeydown: (e) => this.step(e, end),
    }));
    this.track = h('div.phrase-line', this.band, this.line, this.ends);
    this.track.addEventListener('pointerdown', (e) => this.grab(e));
    this.track.addEventListener('pointermove', (e) => this.drag(e));
    for (const type of ['pointerup', 'pointercancel']) this.track.addEventListener(type, () => { this.held = null; });
    this.readout = h('p.practice-read', { role: 'status' });
    this.speed = slider('speed', {
      min: SLOWEST, max: 1, step: 0.05, value: 1, format: (v) => `${Math.round(v * 100)}%`, apply: (v) => { this.choice.rate = v; },
    });
    this.loops = choice('loops', [[0, 'until I stop'], [3, '3'], [5, '5'], [10, '10']], {
      read: () => this.choice.loops, write: (v) => { this.choice.loops = v; },
    });
    this.metronome = toggle('metronome', {
      line: 'a click on the beat', read: () => store.settings.metronome, write: (v) => {
        store.settings.metronome = v;
        store.save();
      },
    });
    this.climb = toggle('faster each time', {
      line: '5% more after a pass of 95% or better', read: () => this.choice.climb, write: (v) => { this.choice.climb = v; },
    });
    this.go = h('button.pill.primary', { type: 'button', onclick: () => this.start() }, h('span.pill-label', 'start practising'));
    this.back = h('button.quiet', { type: 'button', onclick: () => this.close() }, 'cancel');
    this.node = dialog('practice',
      h('header', h('h2', 'practice'), this.back),
      this.heading,
      h('div.practice-part', this.track, this.readout),
      h('div.group', this.speed, this.loops, this.metronome, this.climb),
      this.go,
      h('p.practice-note', 'practice keeps no score.'));
  }

  // `data` is the unpacked song when it is already loaded. `practice` is what is running now,
  // `time` where the music stands, so that "this part" is chosen to begin with.
  async open({ entry, level, data = null, practice = null, time = null }) {
    const token = (this.token = (this.token ?? 0) + 1);
    this.entry = entry;
    this.level = level;
    this.data = null;
    this.heading.textContent = `${entry.title}, ${level}`;
    this.readout.textContent = 'fetching the piece';
    this.go.disabled = true;
    this.track.classList.add('waiting');
    this.go.querySelector('span').textContent = practice ? 'start again from here' : 'start practising';
    if (!this.node.open) this.node.showModal();
    this.back.focus({ focusVisible: false });
    try {
      if (!data) {
        await this.shell.engine.wake();
        data = (await this.shell.engine.loadSong(entry.id)).data;
      }
    } catch (error) {
      console.error(error);
      if (token === this.token) this.readout.textContent = 'could not load this piece. check your connection and try again.';
      return;
    }
    if (token !== this.token || !this.node.open) return;
    this.data = data;
    this.edges = sections(data);
    this.choice = { rate: practice?.rate ?? this.choice.rate, climb: practice?.climb ?? this.choice.climb, loops: practice?.loops ?? this.choice.loops };
    this.speed.set(this.choice.rate);
    for (const control of [this.loops, this.metronome, this.climb]) control.sync();
    const range = practice ?? around(data, time ?? 0);
    [this.a, this.b] = phraseSpan(data, range.from, range.to);
    this.draw();
    this.track.classList.remove('waiting');
    this.paint();
  }

  close() {
    this.token = (this.token ?? 0) + 1;
    this.node.close();
  }

  // The piece as a row of bars, as tall as its chart is busy, parted at each phrase.
  draw() {
    const { notes } = this.data.charts[this.level];
    const bins = new Array(BINS).fill(0);
    for (const note of notes) bins[Math.min(BINS - 1, Math.floor((note.time / this.data.duration) * BINS))] += 1;
    const top = Math.max(...bins, 1);
    const bars = bins.map((n, i) => {
      const bar = document.createElementNS(SVG, 'rect');
      const tall = 4 + 32 * Math.sqrt(n / top);
      bar.setAttribute('x', i + 0.18);
      bar.setAttribute('width', 0.64);
      bar.setAttribute('y', (40 - tall) / 2);
      bar.setAttribute('height', tall);
      return bar;
    });
    const marks = this.edges.slice(1, -1).map((t) => {
      const mark = document.createElementNS(SVG, 'line');
      const x = (t / this.data.duration) * BINS;
      mark.setAttribute('x1', x);
      mark.setAttribute('x2', x);
      mark.setAttribute('y1', 0);
      mark.setAttribute('y2', 40);
      return mark;
    });
    this.bars = bars;
    this.line.replaceChildren(...bars, ...marks);
  }

  get range() {
    return { from: this.edges[this.a], to: this.edges[this.b + 1] };
  }

  paint() {
    const { duration } = this.data;
    const { from, to } = this.range;
    const count = this.data.charts[this.level].notes.filter((n) => n.time >= from && n.time < to).length;
    this.band.style.left = `${(from / duration) * 100}%`;
    this.band.style.width = `${((to - from) / duration) * 100}%`;
    this.bars.forEach((bar, i) => bar.classList.toggle('in', ((i + 0.5) / BINS) * duration >= from && ((i + 0.5) / BINS) * duration < to));
    const last = this.edges.length - 2;
    [[from, this.a], [to, this.b]].forEach(([time, index], end) => {
      const node = this.ends[end];
      node.style.left = `${(time / duration) * 100}%`;
      node.setAttribute('aria-valuemin', 1);
      node.setAttribute('aria-valuemax', last + 1);
      node.setAttribute('aria-valuenow', index + 1);
      node.setAttribute('aria-valuetext', `phrase ${index + 1} of ${last + 1}, ${clockTime(time)}`);
    });
    this.readout.textContent = `${phraseRange(this.data, from, to)}, ${clockTime(from)} to ${clockTime(to)}, ${count} ${count === 1 ? 'note' : 'notes'}`;
    this.go.disabled = !count;
  }

  set(a, b) {
    const last = this.edges.length - 2;
    a = Math.min(Math.max(a, 0), last);
    b = Math.min(Math.max(b, 0), last);
    if (a === this.a && b === this.b) return;
    this.a = a;
    this.b = b;
    this.paint();
    this.shell.sound('notch', { level: 0.16 });
  }

  step(event, end) {
    if (!this.data) return;
    const last = this.edges.length - 2;
    const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -last, End: last, PageDown: -4, PageUp: 4 }[event.key];
    if (!move) return;
    event.preventDefault();
    if (end) this.set(this.a, Math.max(this.a, this.b + move));
    else this.set(Math.min(this.b, this.a + move), this.b);
  }

  phraseAt(x) {
    const t = Math.min(Math.max((x - this.box.left) / this.box.width, 0), 0.9999) * this.data.duration;
    let i = 0;
    while (i < this.edges.length - 2 && this.edges[i + 1] <= t) i += 1;
    return i;
  }

  // Take an end to move it, or press on a phrase to choose it and drag across its neighbours.
  grab(event) {
    if (!this.data || event.button > 0) return;
    event.preventDefault();
    this.box = this.track.getBoundingClientRect();
    this.track.setPointerCapture(event.pointerId);
    const at = (t) => this.box.left + (t / this.data.duration) * this.box.width;
    const { from, to } = this.range;
    const near = [Math.abs(event.clientX - at(from)), Math.abs(event.clientX - at(to))];
    if (Math.min(...near) <= GRIP) {
      const end = near[0] < near[1] ? 0 : 1;
      this.held = { anchor: end ? this.a : this.b };
      this.ends[end].focus({ focusVisible: false });
    } else {
      const i = this.phraseAt(event.clientX);
      this.held = { anchor: i };
      this.set(i, i);
    }
  }

  drag(event) {
    if (!this.held) return;
    const i = this.phraseAt(event.clientX);
    const { anchor } = this.held;
    this.set(Math.min(anchor, i), Math.max(anchor, i));
  }

  start() {
    if (!this.data) return;
    const practice = { ...this.range, ...this.choice };
    this.close();
    this.onStart?.(practice, { entry: this.entry, level: this.level });
  }
}
