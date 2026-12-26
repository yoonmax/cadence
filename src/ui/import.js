// Bringing your own music in: choose a file, hear what was heard, keep it. The transport, tempo
// and colour controls here are shared with the editor.

import '../styles/import.css';
import { Transport } from '../audio/timeline.js';
import { PALETTES, WorkshopError, createProject, tapTempo, workshop } from '../workshop/index.js';
import { clockTime, dialog, h } from './dom.js';

const LEVELS = ['easy', 'normal', 'hard'];
const COLOUR_NAMES = ['peach and rose', 'lilac and pink', 'blue and violet', 'mint and blue', 'gold and coral', 'periwinkle and plum', 'sky and iris', 'lime and sage'];
const AUDIO = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac';
const AHEAD = 0.16;        // how far ahead clicks are placed on the audio clock

export const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
export const coarse = () => matchMedia('(pointer: coarse)').matches;
export const sizeLabel = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} kb` : `${(bytes / 1e6).toFixed(1)} mb`);

// Index of the last beat at or before `time`, or -1.
export function beatAt(beats, time) {
  let low = -1;
  let high = beats.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (beats[mid] <= time) low = mid;
    else high = mid - 1;
  }
  return low;
}

export const inBar = (index, downbeat) => (((index - downbeat) % 4) + 4) % 4;

export function clickBeats(project, from, to, emit) {
  const { beats, downbeat } = project;
  for (let i = beatAt(beats, from - 1e-6) + 1; i < beats.length && beats[i] < to; i += 1) {
    const one = inBar(i, downbeat) === 0;
    emit(beats[i], one ? 'downbeat' : 'beat', one ? 0.75 : 0.55);
  }
}

// The loudest moment, so that a quiet file still draws tall.
export function peakGain(peaks) {
  const { min, max } = peaks.levels[peaks.levels.length - 1];
  let top = 0;
  for (let i = 0; i < max.length; i += 1) top = Math.max(top, max[i], -min[i]);
  return top > 0.001 ? 1 / top : 1;
}

// The waveform between two times, filled into `width` pixels from `x`, one column a pixel.
export function drawWave(g, peaks, gain, from, to, x, width, middle, half) {
  const per = ((to - from) * peaks.sampleRate) / width;
  let level = peaks.levels[0];
  for (let i = 1; i < peaks.levels.length && peaks.levels[i].step <= per; i += 1) level = peaks.levels[i];
  const { min, max, step } = level;
  const bins = per / step;
  const first = (from * peaks.sampleRate) / step;
  // Columns keep to the same samples while the view slides, so the shape does not shimmer.
  const start = Math.floor(first / bins);
  const shift = x - (first / bins - start);
  const columns = Math.ceil(width) + 1;
  g.beginPath();
  for (let edge = 0; edge < 2; edge += 1) {
    for (let c = 0; c <= columns; c += 1) {
      const at = edge ? columns - c : c;
      const a = Math.max(0, Math.floor((start + at) * bins));
      const b = Math.min(max.length, Math.max(a + 1, Math.floor((start + at + 1) * bins)));
      let reach = 0;
      if (edge) for (let i = a; i < b; i += 1) reach = Math.max(reach, -min[i]);
      else for (let i = a; i < b; i += 1) reach = Math.max(reach, max[i]);
      const y = middle + (edge ? 1 : -1) * Math.max(0.6, reach * gain * half);
      if (!edge && !c) g.moveTo(shift + at, y);
      else g.lineTo(shift + at, y);
    }
  }
  g.closePath();
  g.fill();
}

// Plays a decoded file on the engine's clock, so that what is drawn is what is heard.
export class Deck {
  constructor(engine) {
    this.engine = engine;
    this.buffer = null;
    this.playing = false;
    this.held = 0;
    this.token = 0;
    this.cue = null;          // (from, to, emit) places sounds for that stretch of the piece
  }

  load(buffer) {
    this.stop();
    this.buffer = buffer;
    this.held = 0;
  }

  get duration() {
    return this.buffer?.duration ?? 0;
  }

  // Where the listener is at a page timestamp, with their calibration applied.
  timeAt(pageMs) {
    if (!this.playing) return this.held;
    return this.transport.heardAt(pageMs) - this.engine.settings.offset / 1000;
  }

  time() {
    return this.playing ? clamp(this.timeAt(performance.now()), this.from, this.duration) : this.held;
  }

  seek(time) {
    const to = clamp(time, 0, Math.max(0, this.duration - 0.01));
    if (this.playing) this.play(to);
    else this.held = to;
  }

  async play(from = this.held) {
    if (!this.buffer) return false;
    this.stop();
    const token = this.token;
    this.held = from >= this.duration - 0.05 ? 0 : Math.max(0, from);
    try {
      await this.engine.wake();
    } catch (error) {
      console.error(error);
      return false;
    }
    if (token !== this.token || !this.engine.ready) return false;
    const { ctx } = this.engine;
    const at = ctx.currentTime + 0.08;
    this.from = this.held;
    this.transport = new Transport(this.engine.clock);
    this.transport.start(at, this.from);
    this.source = new AudioBufferSourceNode(ctx, { buffer: this.buffer });
    this.gain = new GainNode(ctx, { gain: 0 });
    this.gain.gain.setValueAtTime(0, at);
    this.gain.gain.linearRampToValueAtTime(1, at + 0.012);
    this.source.connect(this.gain).connect(this.engine.finished);
    this.source.start(at, this.from);
    this.cued = this.from;
    this.playing = true;
    this.update();
    return true;
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  // Once a frame: end at the end, and lay the next sounds on the clock.
  update() {
    if (!this.playing) return;
    if (this.time() >= this.duration - 0.005) {
      this.pause();
      return;
    }
    const { ctx } = this.engine;
    const horizon = this.transport.songTimeAt(ctx.currentTime + AHEAD);
    if (horizon <= this.cued) return;
    this.cue?.(this.cued, horizon, (time, name, level) => {
      const at = this.transport.audioTimeOf(time);
      if (at >= ctx.currentTime - 0.02) this.engine.effect(name, { at: Math.max(at, ctx.currentTime), level });
    });
    this.cued = horizon;
  }

  pause() {
    if (!this.playing) {
      this.token += 1;
      return;
    }
    const at = this.time();
    this.stop();
    this.held = at;
  }

  stop() {
    this.token += 1;
    this.playing = false;
    if (!this.source) return;
    const { source, gain } = this;
    this.source = null;
    const t = this.engine.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, 0.008);
    source.stop(t + 0.05);
    source.onended = () => gain.disconnect();
  }
}

// Anything the engine already holds for this piece is out of date once its chart changes.
export function forget(engine, id) {
  engine.songs.delete(id);
  if (engine.ahead?.id !== id) return;
  engine.ahead.control.abort();
  engine.ahead = null;
}

// Puts the project in the vault and resolves to its library entry.
export async function keep(shell, project) {
  const { chart, entry } = project.toSong();
  const before = await shell.vault.getSong(project.id).catch(() => null);
  await shell.vault.putSong({ chart, entry, audio: project.audio, at: before?.at });
  project.saved();
  forget(shell.engine, project.id);
  await shell.gatherOwn();
  return shell.entry(entry.id) ?? entry;
}

// The two colours a piece is seen in.
export function colourChoice(read, write) {
  const buttons = PALETTES.map(([a, b], i) => h('button.swatch', {
    type: 'button', role: 'radio', 'aria-label': COLOUR_NAMES[i] ?? `colours ${i + 1}`, style: `--a:${a};--b:${b}`, onclick: () => pick(i),
  }));
  const index = () => PALETTES.findIndex(([a, b]) => read()?.[0] === a && read()?.[1] === b);
  const sync = () => {
    const at = index();
    buttons.forEach((button, i) => {
      button.setAttribute('aria-checked', String(i === at));
      button.tabIndex = i === Math.max(at, 0) ? 0 : -1;
    });
  };
  const pick = (i) => {
    write(PALETTES[i]);
    sync();
  };
  const node = h('div.swatches', { role: 'radiogroup', 'aria-label': 'two colours' }, buttons);
  node.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (buttons.indexOf(e.target) + step + buttons.length) % buttons.length;
    pick(next);
    buttons[next].focus();
  });
  node.sync = sync;
  return node;
}

// The tempo, where the bar starts, and both checked by ear.
export class TempoControl {
  constructor({ shell, deck }) {
    Object.assign(this, { shell, deck });
    this.project = null;
    this.taps = null;
    this.written = '';
    this.lit = -1;
    const button = (label, onclick, props = {}) => h('button.quiet', { type: 'button', onclick, ...props }, label);
    this.number = h('input.tempo-number', {
      type: 'number', min: 30, max: 330, step: 'any', inputMode: 'decimal', 'aria-label': 'tempo in beats a minute',
      onchange: () => this.apply(Number(this.number.value)),
    });
    this.hear = button('hear it', () => this.listen(), { 'aria-pressed': 'false' });
    this.tapButton = button('tap along', () => this.startTapping());
    this.half = button('halve', () => this.apply(this.project.bpm / 2));
    this.double = button('double', () => this.apply(this.project.bpm * 2));
    this.dots = [1, 2, 3, 4].map((n) => h('i', {}, String(n)));
    this.one = button('this is one', () => this.setOne(), { title: 'press as you hear the first beat of a bar' });
    this.pad = h('button.pill.tap', { type: 'button', onpointerdown: (e) => this.tap(e.timeStamp), onclick: (e) => !e.detail && this.tap(e.timeStamp) },
      h('span.pill-label', 'tap'));
    this.use = button('use this tempo', () => this.finishTapping(true));
    this.tapping = h('div.tempo-tapping', { hidden: true }, this.pad, this.use, button('cancel', () => this.finishTapping(false)));
    this.note = h('p.tempo-note', { 'aria-live': 'polite' });
    this.stale = h('p.tempo-stale', { hidden: true }, 'the notes have not moved. ',
      h('button.inline', { type: 'button', onclick: () => this.rewrite() }, 'write all three charts again'), ' for this tempo.');
    this.node = h('div.tempo',
      h('div.tempo-read', this.number, h('span', 'beats a minute')),
      h('div.tempo-tools', this.hear, this.tapButton, this.half, this.double),
      h('div.tempo-bar',
        h('span.tempo-dots', { 'aria-hidden': 'true' }, this.dots),
        this.one,
        h('span.tempo-shift',
          button('bar earlier', () => this.shiftBar(-1), { 'aria-label': 'start the bar one beat earlier' }),
          button('bar later', () => this.shiftBar(1), { 'aria-label': 'start the bar one beat later' }))),
      this.tapping, this.note, this.stale);
  }

  get grid() {
    return `${this.project.bpm}:${(this.project.beats[this.project.downbeat] ?? 0).toFixed(3)}`;
  }

  bind(project) {
    this.project = project;
    this.written = this.grid;
    this.finishTapping(false);
    this.note.textContent = '';
    this.sync();
  }

  sync() {
    if (!this.project) return;
    const { bpm } = this.project;
    if (document.activeElement !== this.number) this.number.value = String(Math.round(bpm * 100) / 100);
    this.half.disabled = bpm / 2 < 30;
    this.double.disabled = bpm * 2 > 330;
    this.stale.hidden = this.grid === this.written;
  }

  apply(bpm, first) {
    const at = first ?? this.project.beats[this.project.downbeat] ?? 0;
    if (!this.project.setTempo(bpm, at)) {
      this.note.textContent = 'a tempo is between 30 and 330.';
      this.sync();
      return;
    }
    this.number.blur();
    this.note.textContent = `${Math.round(this.project.bpm * 100) / 100} beats a minute.`;
    this.restartClicks();
    this.sync();
  }

  // Clicks already on the clock belong to the old grid.
  restartClicks() {
    if (this.deck.playing) this.deck.play(this.deck.time());
  }

  listen(on = !this.deck.playing) {
    if (on) {
      this.deck.cue = (from, to, emit) => clickBeats(this.project, from, to, emit);
      this.deck.play();
    } else this.deck.pause();
  }

  setOne() {
    if (!this.deck.playing) {
      this.note.textContent = 'press hear it first, then this as you hear the first beat of a bar.';
      this.listen(true);
      return;
    }
    const { beats } = this.project;
    const now = this.deck.time();
    const i = Math.max(0, beatAt(beats, now));
    const near = beats[i + 1] !== undefined && beats[i + 1] - now < now - beats[i] ? beats[i + 1] : beats[i];
    this.apply(this.project.bpm, near);
    this.note.textContent = 'the bar starts there now.';
  }

  shiftBar(by) {
    const first = this.project.beats[this.project.downbeat] ?? 0;
    const beat = 60 / this.project.bpm;
    let to = first + by * beat;
    if (to < 0) to += beat * 4;
    this.apply(this.project.bpm, to);
    this.note.textContent = by < 0 ? 'the bar starts a beat earlier.' : 'the bar starts a beat later.';
  }

  startTapping() {
    this.taps = [];
    this.tapping.hidden = false;
    this.use.disabled = true;
    this.note.textContent = 'tap the beat you hear, four times or more. space works too.';
    this.deck.cue = null;
    this.deck.play();
    this.pad.focus({ preventScroll: false });
  }

  tap(stamp) {
    if (!this.taps || !this.deck.playing) return;
    this.taps.push(this.deck.timeAt(stamp));
    this.heard = tapTempo(this.taps);
    this.use.disabled = !this.heard;
    this.note.textContent = this.heard ? `${this.heard.bpm} beats a minute, from ${this.taps.length} taps.` : `${this.taps.length} of 4 taps.`;
  }

  finishTapping(use) {
    if (!this.taps) return;
    this.taps = null;
    this.tapping.hidden = true;
    this.note.textContent = '';
    this.deck.pause();
    if (!use || !this.heard) return;
    // The tapped pulse, keeping the bar as near as it was to where it began before.
    const period = 60 / this.heard.bpm;
    const old = this.project.beats[this.project.downbeat] ?? 0;
    let first = this.heard.first + Math.round((old - this.heard.first) / period) * period;
    if (first < 0) first += period * 4;
    this.apply(this.heard.bpm, first);
    this.heard = null;
    this.tapButton.focus();
  }

  rewrite() {
    this.project.regenerate();
    this.written = this.grid;
    this.note.textContent = 'all three charts are written again.';
    this.sync();
    this.shell.sound('rise', { level: 0.25 });
  }

  keyDown(event) {
    if (!this.taps) return false;
    if (event.key === 'Escape') this.finishTapping(false);
    else if (event.code === 'Space' || event.code === 'KeyT') {
      if (!event.repeat) this.tap(event.timeStamp);
    } else if (event.key === 'Enter' && this.heard && event.target === this.pad) this.finishTapping(true);
    else return false;
    event.preventDefault();
    return true;
  }

  // Lights the beat of the bar being heard.
  frame() {
    const playing = this.deck.playing;
    if (this.playing !== playing) {
      this.playing = playing;
      this.hear.textContent = playing ? 'stop' : 'hear it';
      this.hear.setAttribute('aria-pressed', String(playing));
    }
    let lit = -1;
    if (playing && this.project) {
      const i = beatAt(this.project.beats, this.deck.time());
      if (i >= 0) lit = inBar(i, this.project.downbeat);
    }
    if (lit === this.lit) return;
    this.lit = lit;
    this.dots.forEach((dot, i) => dot.classList.toggle('lit', i === lit));
  }
}

export class ImportView {
  constructor(shell) {
    this.shell = shell;
    this.step = 'choose';
    this.project = null;
    this.level = 'normal';
    this.deck = new Deck(shell.engine);
    this.tempo = new TempoControl({ shell, deck: this.deck });
    this.build();
    this.onDrag = (e) => this.drag(e);
    this.onDrop = (e) => this.drop(e);
    this.onHidden = () => document.hidden && this.deck.pause();
    this.frame = this.frame.bind(this);
  }

  build() {
    const quiet = (label, onclick, props = {}) => h('button.quiet', { type: 'button', onclick, ...props }, label);
    this.file = h('input.visually-hidden', {
      type: 'file', accept: AUDIO, tabIndex: -1, 'aria-hidden': 'true',
      onchange: () => {
        const [file] = this.file.files;
        this.file.value = '';
        if (file) this.read(file);
      },
    });

    this.headline = h('h1.im-headline', 'bring your own music.');
    this.chooseButton = h('button.pill.primary', {
      type: 'button',
      onclick: () => {
        this.shell.engine.wake().catch(() => {});
        this.file.click();
      },
    }, h('span.pill-label', 'choose a file'));
    this.error = h('p.im-error', { role: 'alert' });
    this.list = h('ul.own-list');
    this.warning = h('p.im-warning', { hidden: true }, 'this browser cannot keep files. pieces you bring will be gone when you close the page.');
    this.ownTitle = h('h2', 'your pieces');
    this.own = h('div.im-own', this.ownTitle, this.warning, this.list);
    this.choose = h('div.im-choose',
      h('div.im-lead',
        this.headline,
        h('p.lead', 'only bring music you own or may use. it stays on this device and is never sent anywhere.'),
        this.chooseButton,
        h('p.fine', 'or drop it anywhere here. mp3, m4a and wav usually work, up to 12 minutes and 200 mb.'),
        this.error),
      this.own);

    this.fileName = h('p.im-file');
    this.stage = h('p.im-stage', { 'aria-live': 'polite' });
    this.bar = h('i');
    this.progress = h('div.im-progress', { role: 'progressbar', 'aria-label': 'listening', 'aria-valuemin': 0, 'aria-valuemax': 100 }, this.bar);
    this.cancel = quiet('stop', () => this.abort?.abort());
    this.listening = h('div.im-listening', { hidden: true }, this.fileName, this.stage, this.progress,
      h('p.fine', 'the file is read on this device. nothing is sent.'), this.cancel);

    const input = (name, label) => {
      const node = h(`input.${name}`, { type: 'text', maxLength: 80, 'aria-label': label, placeholder: label, autocomplete: 'off' });
      node.spellcheck = false;
      return node;
    };
    this.titleInput = input('im-title', 'title');
    this.titleInput.addEventListener('change', () => this.rename());
    this.artistInput = input('im-artist', 'artist');
    this.artistInput.addEventListener('change', () => this.rename());
    this.about = h('p.im-about');
    this.wave = h('canvas.im-wave', {
      tabIndex: 0, role: 'slider', 'aria-label': 'listen from', 'aria-valuemin': 0,
      onpointerdown: (e) => this.seekTo(e),
      onkeydown: (e) => {
        const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        this.deck.seek(this.deck.time() + step);
        this.drawn = -1;
      },
    });
    this.colours = colourChoice(() => this.project?.meta.palette, (palette) => {
      this.project.setMeta({ palette });
      this.shell.stage.setPalette(palette);
      this.drawn = -1;
    });
    this.levels = LEVELS.map((level) => h('button.option', {
      type: 'button', role: 'radio', onclick: () => this.setLevel(level),
    }, level, h('span.weight', { 'aria-hidden': 'true' })));
    const levels = h('div.options.im-levels', { role: 'radiogroup', 'aria-label': 'difficulty' }, this.levels);
    levels.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const next = (LEVELS.indexOf(this.level) + step + 3) % 3;
      this.setLevel(LEVELS[next]);
      this.levels[next].focus();
    });
    this.playButton = h('button.pill.primary', { type: 'button', onclick: () => this.commit('play') }, h('span.pill-label', 'play'));
    this.refineButton = h('button.pill', { type: 'button', onclick: () => this.commit('refine') }, h('span.pill-label', 'refine'));
    this.afresh = h('p.im-kept', { hidden: true }, 'you already have this piece, so your charts were kept. ',
      h('button.inline', { type: 'button', onclick: () => this.startOver() }, 'write them afresh'));
    this.saveError = h('p.im-error', { role: 'alert' });
    this.confirm = h('div.im-confirm', { hidden: true },
      h('div.im-names', this.titleInput, this.artistInput, this.about),
      this.wave,
      h('div.im-check',
        h('section', { 'aria-label': 'tempo' }, h('h2', 'is this the beat?'), this.tempo.node),
        h('section', { 'aria-label': 'finish' },
          h('h2', 'two colours'), this.colours,
          h('p.im-honest', 'these charts were written by listening, not by a person. treat them as a starting point and refine what feels wrong.'),
          this.afresh,
          levels,
          h('div.im-actions', this.playButton, this.refineButton, quiet('discard', () => this.reset())),
          this.saveError)));

    this.removeLine = h('p.lead');
    this.sheet = dialog('own-remove',
      h('h2', 'remove this piece?'), this.removeLine,
      h('div.sheet-actions',
        h('button.pill', { type: 'button', onclick: () => this.remove() }, h('span.pill-label', 'remove')),
        quiet('keep it', () => this.sheet.close(), { autofocus: true })));

    this.scroll = h('div.im-scroll', this.choose, this.listening, this.confirm);
    this.node = h('section.screen.import', { 'aria-label': 'bring your own music' },
      quiet('back', () => this.shell.back(), { class: 'quiet im-back' }), this.scroll, this.file, this.sheet);
  }

  show(params = {}) {
    this.active = true;
    this.shell.engine.stopPreview?.();
    window.addEventListener('dragenter', this.onDrag);
    window.addEventListener('dragover', this.onDrag);
    window.addEventListener('dragleave', this.onDrag);
    window.addEventListener('drop', this.onDrop);
    document.addEventListener('visibilitychange', this.onHidden);
    // A kept piece has moved on to the library or the editor.
    if (this.step === 'confirm' && this.handed) this.reset();
    this.renaming = null;
    this.renderOwn();
    if (this.step === 'confirm') this.dress();
    this.drawn = -1;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
    if (params.file) this.read(params.file);
    else if (this.step === 'choose') queueMicrotask(() => this.chooseButton.focus({ preventScroll: true, focusVisible: false }));
  }

  hide() {
    this.active = false;
    this.abort?.abort();
    cancelAnimationFrame(this.raf);
    this.tempo.finishTapping(false);
    this.deck.pause();
    this.node.classList.remove('dragging');
    window.removeEventListener('dragenter', this.onDrag);
    window.removeEventListener('dragover', this.onDrag);
    window.removeEventListener('dragleave', this.onDrag);
    window.removeEventListener('drop', this.onDrop);
    document.removeEventListener('visibilitychange', this.onHidden);
  }

  place() {
    this.drawn = -1;
  }

  to(step) {
    this.step = step;
    this.choose.hidden = step !== 'choose';
    this.listening.hidden = step !== 'listening';
    this.confirm.hidden = step !== 'confirm';
    this.scroll.scrollTop = 0;
  }

  reset() {
    this.deck.load(null);
    this.project = null;
    this.handed = false;
    this.to('choose');
    this.renderOwn();
    this.chooseButton.focus({ preventScroll: true, focusVisible: false });
  }

  drag(event) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    const over = event.type === 'dragleave' ? Boolean(event.relatedTarget) : true;
    const open = over && this.step !== 'listening';
    this.node.classList.toggle('dragging', open);
    this.headline.textContent = open ? 'let go to listen.' : 'bring your own music.';
  }

  drop(event) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.node.classList.remove('dragging');
    this.headline.textContent = 'bring your own music.';
    const files = [...event.dataTransfer.files];
    if (!files.length || this.step === 'listening') return;
    if (files.length > 1) this.shell.notice({ title: 'one piece at a time', line: `listening to ${files[0].name}` });
    this.read(files[0]);
  }

  async read(file) {
    if (/\.json$/i.test(file.name)) {
      this.to('choose');
      this.error.textContent = 'that is a chart file. open it from the editor, on the piece it was made for.';
      return;
    }
    this.deck.load(null);
    this.error.textContent = '';
    this.saveError.textContent = '';
    this.fileName.textContent = file.name;
    this.stage.textContent = 'opening the file';
    this.bar.style.transform = 'scaleX(0)';
    this.to('listening');
    this.cancel.focus({ preventScroll: true, focusVisible: false });
    this.shell.sound('rise', { level: 0.3 });
    const abort = new AbortController();
    this.abort = abort;
    try {
      let project = await workshop.open(file, (fraction, label) => {
        if (this.abort !== abort) return;
        this.bar.style.transform = `scaleX(${fraction})`;
        this.progress.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
        if (this.stage.textContent !== label) this.stage.textContent = label;
      }, { ctx: this.shell.engine.ctx ?? undefined, signal: abort.signal });
      if (abort.signal.aborted) throw new WorkshopError('stopped.');
      const kept = await this.shell.vault.getSong(project.id).catch(() => null);
      if (abort.signal.aborted) throw new WorkshopError('stopped.');
      this.kept = Boolean(kept);
      if (kept) {
        const { analysis, buffer } = project;
        project = createProject({ analysis, saved: kept.chart });
        Object.assign(project, { audio: file, buffer });
      }
      this.present(project);
    } catch (error) {
      if (this.abort !== abort) return;
      this.to('choose');
      if (!abort.signal.aborted) {
        if (!(error instanceof WorkshopError)) console.error(error);
        this.error.textContent = error instanceof WorkshopError ? error.message : 'something went wrong while listening. try another file.';
      }
      if (this.active) this.chooseButton.focus({ preventScroll: true });
    }
  }

  present(project) {
    this.project = project;
    this.handed = false;
    this.deck.load(project.buffer);
    this.gain = peakGain(project.analysis.peaks);
    this.tempo.bind(project);
    this.titleInput.value = project.meta.title;
    this.artistInput.value = project.meta.composer;
    this.afresh.hidden = !this.kept;
    this.colours.sync();
    this.to('confirm');
    this.setLevel(this.level);
    this.describe();
    this.dress();
    this.drawn = -1;
    this.playButton.focus({ preventScroll: true, focusVisible: false });
    this.shell.sound('reveal', { level: 0.28 });
    this.shell.say(`Listened. ${project.meta.title}, ${Math.round(project.bpm)} beats a minute. Check the details, then play or refine.`);
  }

  describe() {
    const { duration, analysis } = this.project;
    const unsure = !this.kept && analysis.confidence < 0.3 ? ' the beat was hard to hear, so check the tempo.' : '';
    this.about.textContent = `${clockTime(duration)} long.${unsure}`;
    this.wave.setAttribute('aria-valuemax', String(Math.round(duration)));
  }

  dress() {
    const { project } = this;
    this.shell.stage.setPalette(project.meta.palette);
    this.shell.dress({ id: project.id, bpm: project.bpm, palette: project.meta.palette, motif: project.meta.motif });
  }

  rename() {
    if (!this.project) return;
    this.project.setMeta({ title: this.titleInput.value, composer: this.artistInput.value });
    this.titleInput.value = this.project.meta.title;
    this.artistInput.value = this.project.meta.composer;
  }

  setLevel(level) {
    this.level = level;
    this.project?.setLevel(level);
    this.levels.forEach((button, i) => {
      const own = LEVELS[i];
      button.setAttribute('aria-checked', String(own === level));
      button.tabIndex = own === level ? 0 : -1;
      const count = this.project?.notes(own).length ?? 0;
      button.lastChild.textContent = String(count);
      button.setAttribute('aria-label', `${own}, ${count} notes`);
    });
  }

  startOver() {
    this.project.regenerate();
    this.tempo.written = this.tempo.grid;
    this.tempo.sync();
    this.afresh.hidden = true;
    this.kept = false;
    this.setLevel(this.level);
    this.playButton.focus();
  }

  async commit(next) {
    if (this.saving || !this.project) return;
    this.saving = true;
    this.playButton.disabled = this.refineButton.disabled = true;
    this.tempo.finishTapping(false);
    this.deck.pause();
    this.saveError.textContent = '';
    const { project, level } = this;
    try {
      this.rename();
      const entry = await keep(this.shell, project);
      this.handed = true;
      if (next === 'play') await this.shell.play(entry, level, { mode: 'standard' });
      else {
        project.setLevel(level);
        this.shell.open('editor', { project });
      }
    } catch (error) {
      console.error(error);
      this.saveError.textContent = error.name === 'VaultError' ? error.message : 'the piece could not be kept. try again.';
    } finally {
      this.saving = false;
      this.playButton.disabled = this.refineButton.disabled = false;
    }
  }

  async renderOwn() {
    const token = (this.listing = (this.listing ?? 0) + 1);
    let songs = [];
    let lasting = true;
    try {
      lasting = await this.shell.vault.ready();
      songs = await this.shell.vault.listSongs();
    } catch (error) {
      console.error(error);
      this.error.textContent = error.message;
    }
    if (token !== this.listing) return;
    this.warning.hidden = lasting;
    this.own.hidden = !songs.length && lasting;
    this.ownTitle.hidden = !songs.length;
    this.list.replaceChildren(...songs.map((song) => this.row(song)));
  }

  row(song) {
    const { entry, chart, audio } = song;
    const quiet = (label, onclick) => h('button.quiet', { type: 'button', onclick, 'aria-label': `${label} ${entry.title}` }, label);
    const size = (audio?.size ?? audio?.byteLength ?? 0) + JSON.stringify(chart).length;
    if (this.renaming === entry.id) {
      const title = h('input', { type: 'text', value: entry.title, maxLength: 80, 'aria-label': 'title' });
      const artist = h('input', { type: 'text', value: entry.composer, maxLength: 80, 'aria-label': 'artist', placeholder: 'artist' });
      return h('li.own-row.editing', h('form.own-form', {
        onsubmit: (e) => {
          e.preventDefault();
          this.retitle(entry.id, title.value, artist.value);
        },
      }, title, artist, h('button.quiet', { type: 'submit' }, 'keep the name'), h('button.quiet', { type: 'button', onclick: () => this.endRename() }, 'cancel')));
    }
    return h('li.own-row', { 'data-song': entry.id },
      h('div.own-name', h('p.own-title', entry.title),
        h('p.own-by', [entry.composer, clockTime(entry.duration), sizeLabel(size)].filter(Boolean).join(', '))),
      h('div.own-actions',
        quiet('play', () => this.playOwn(entry.id)),
        quiet('refine', () => this.shell.open('editor', { id: entry.id })),
        quiet('rename', () => {
          this.renaming = entry.id;
          this.renderOwn().then(() => this.list.querySelector('input')?.select());
        }),
        quiet('remove', () => {
          this.removing = entry;
          this.removeLine.textContent = `${entry.title}: its charts and the copy of the audio kept here will be gone. the file on your disk is not touched.`;
          this.sheet.showModal();
        })));
  }

  playOwn(id) {
    const entry = this.shell.entry(id);
    const last = this.shell.store.last.level;
    if (entry) this.shell.play(entry, LEVELS.includes(last) ? last : 'normal', { mode: 'standard' });
  }

  endRename() {
    const id = this.renaming;
    this.renaming = null;
    this.renderOwn().then(() => this.list.querySelector(`[data-song="${id}"] button:nth-child(3)`)?.focus());
  }

  async retitle(id, title, composer) {
    const clean = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 80);
    try {
      const kept = await this.shell.vault.getSong(id);
      if (kept) {
        const names = { title: clean(title) || kept.entry.title, composer: clean(composer) };
        names.short = names.composer || names.title;
        await this.shell.vault.putSong({ ...kept, entry: { ...kept.entry, ...names }, chart: { ...kept.chart, ...names } });
        forget(this.shell.engine, id);
        await this.shell.gatherOwn();
        this.shell.say(`Renamed to ${names.title}.`);
      }
    } catch (error) {
      this.error.textContent = error.message;
    }
    this.endRename();
  }

  async remove() {
    const { id, title } = this.removing;
    this.sheet.close();
    try {
      await this.shell.vault.removeSong(id);
      forget(this.shell.engine, id);
      await this.shell.gatherOwn();
      this.shell.notice({ title: 'removed', line: title });
    } catch (error) {
      this.error.textContent = error.message;
    }
    await this.renderOwn();
    this.chooseButton.focus({ preventScroll: true });
  }

  seekTo(event) {
    const box = this.wave.getBoundingClientRect();
    this.deck.seek(((event.clientX - box.left) / box.width) * this.deck.duration);
    this.drawn = -1;
  }

  keyDown(event) {
    if (!this.node.classList.contains('on')) return false;
    if (this.step === 'confirm' && this.tempo.keyDown(event)) return true;
    const typing = event.target.matches?.('input[type="text"], input[type="number"]');
    if (event.key === 'Escape') {
      if (this.step === 'listening') this.abort?.abort();
      else if (this.renaming) this.endRename();
      else if (typing) event.target.blur();
      else return false;
      event.preventDefault();
      return true;
    }
    if (typing) {
      if (event.key === 'Enter' && this.step === 'confirm') event.target.blur();
      return false;
    }
    if (this.step === 'confirm' && event.code === 'Space' && !event.target.matches?.('button:focus-visible')) {
      event.preventDefault();
      if (!event.repeat) this.tempo.listen();
      return true;
    }
    return false;
  }

  frame() {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.frame);
    // Play starts from here without the screen being told to hide.
    if (!this.node.classList.contains('on')) {
      if (this.shell.stage.mode === 'play') this.hide();
      return;
    }
    if (this.step !== 'confirm' || !this.project) return;
    this.deck.update();
    this.tempo.sync();
    this.tempo.frame();
    this.drawWaveform();
  }

  drawWaveform() {
    const canvas = this.wave;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const time = this.deck.time();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const key = `${width}x${height}@${ratio}:${Math.round((time / this.deck.duration) * width * ratio)}:${this.project.version}`;
    if (key === this.drawn) return;
    this.drawn = key;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    const { duration, beats, downbeat, analysis, meta } = this.project;
    const at = (time / duration) * width;
    const body = height - 14;
    const colours = g.createLinearGradient(0, 0, width, 0);
    colours.addColorStop(0, meta.palette[0]);
    colours.addColorStop(1, meta.palette[1]);
    g.fillStyle = colours;
    g.globalAlpha = 0.42;
    drawWave(g, analysis.peaks, this.gain, 0, duration, 0, width, body / 2, body / 2 - 2);
    g.save();
    g.beginPath();
    g.rect(0, 0, at, body);
    g.clip();
    g.globalAlpha = 1;
    drawWave(g, analysis.peaks, this.gain, 0, duration, 0, width, body / 2, body / 2 - 2);
    g.restore();
    g.globalAlpha = 1;
    // Bars, or every few of them where they would crowd.
    const every = Math.max(1, Math.ceil(7 / ((240 / this.project.bpm / duration) * width)));
    g.fillStyle = 'rgba(184, 212, 245, 0.55)';
    for (let i = downbeat, bar = 0; i < beats.length; i += 4, bar += 1) {
      if (bar % every === 0) g.fillRect(Math.round((beats[i] / duration) * width), height - 9, 1, 8);
    }
    g.fillStyle = '#edf3fa';
    g.fillRect(clamp(at - 0.75, 0, width - 1.5), 0, 1.5, height);
    canvas.setAttribute('aria-valuenow', String(Math.round(time)));
    canvas.setAttribute('aria-valuetext', `${clockTime(time)} of ${clockTime(duration)}`);
  }
}
