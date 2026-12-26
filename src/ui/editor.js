// Refining the charts of a player's own piece: the waveform with four lanes beneath, on the same
// clock as the sound. The document and its history live in workshop/project.js.

import '../styles/editor.css';
import { unpackSong } from '../game/song.js';
import { LANE_COLORS } from '../look/registry.js';
import { DIVISIONS, workshop } from '../workshop/index.js';
import { clockTime, dialog, h, keyName } from './dom.js';
import {
  Deck, TempoControl, beatAt, clamp, clickBeats, coarse, colourChoice, drawWave, forget, inBar, keep, peakGain,
} from './import.js';

const LEVELS = ['easy', 'normal', 'hard'];
const RULER = 24;
const CLOSEST_ZOOM = 600;        // pixels a second
const HOLD_AFTER = 0.28;         // a key down this long while the music plays writes a hold
const LONG_PRESS = 420;
const SNAPS = [...DIVISIONS.filter(Boolean), 0];
const FONT = "500 14px 'Outfit Variable', system-ui, sans-serif";
const NIGHT = '#101925';

const stamp = (t) => `${Math.floor(Math.round(t * 100) / 6000)}:${((Math.round(t * 100) % 6000) / 100).toFixed(2).padStart(5, '0')}`;
const named = ({ title, composer }) => `${title}\n${composer}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fileName = (title) => `${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'chart'}.cadence-chart.json`;

// First note at or after `time`; notes are kept in time order.
function firstFrom(notes, time) {
  let low = 0;
  let high = notes.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (notes[mid].time < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

export class Editor {
  constructor(shell) {
    this.shell = shell;
    this.project = null;
    this.drafts = new Map();                 // unsaved work set aside for another piece
    this.deck = new Deck(shell.engine);
    this.tempo = new TempoControl({ shell, deck: this.deck });
    this.view = { start: 0, pps: 0 };
    this.width = 0;
    this.height = 0;
    this.selection = new Set();
    this.clipboard = [];
    this.flagged = new Set();
    this.problems = [];
    this.held = new Map();                   // keys writing a note: code -> { id, time, down }
    this.pointers = new Map();
    this.writing = new Map();                // fingers writing along: pointerId -> code
    this.gesture = null;
    this.division = 4;
    this.click = false;
    this.hits = true;
    this.picking = false;                    // touch: dragging draws a selection box
    this.follow = true;
    this.build();
    this.frame = this.frame.bind(this);
    this.cue = this.cue.bind(this);
    this.onKeyUp = (e) => {
      // Some browsers press a focused button as the space bar comes up, whatever was done as it went down.
      if (e.code === 'Space' && this.project && !e.target.matches?.('input, button:focus-visible')) e.preventDefault();
      if (this.held.has(e.code)) this.lift(e.code, e.timeStamp);
    };
    this.onBlur = () => this.liftAll();
    this.onHidden = () => document.hidden && this.deck.pause();
    this.resized = new ResizeObserver(() => this.measure());
    this.resized.observe(this.track);
    this.resized.observe(this.over);
    window.addEventListener('beforeunload', (e) => {
      if (this.project?.dirty || [...this.drafts.values()].some((p) => p.dirty)) e.preventDefault();
    });
  }

  build() {
    const button = (label, onclick, props = {}) => h('button.quiet', { type: 'button', onclick, ...props }, label);
    // A narrow screen has room for a sign or a shorter word; the name read aloud stays whole.
    const short = (long, brief, onclick, props) => {
      const node = button(long, onclick, { 'aria-label': long, ...props });
      node.replaceChildren(h('span.ed-long', long), h('span.ed-brief', { 'aria-hidden': 'true' }, brief));
      return node;
    };

    this.nameTitle = h('span.ed-title');
    this.nameBy = h('span.ed-by');
    this.nameButton = h('button.ed-name', { type: 'button', onclick: () => this.openPiece() }, this.nameTitle, this.nameBy);
    this.levelButtons = LEVELS.map((level) => h('button.option', { type: 'button', role: 'radio', onclick: () => this.setLevel(level) }, level));
    this.levels = h('div.options.ed-levels', { role: 'radiogroup', 'aria-label': 'difficulty' }, this.levelButtons);
    this.levels.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const next = (LEVELS.indexOf(this.project.level) + step + 3) % 3;
      this.setLevel(LEVELS[next]);
      this.levelButtons[next].focus();
    });
    this.problemButton = button('no problems', () => this.openProblems(), { class: 'quiet ed-problems' });
    this.saveButton = h('button.pill.ed-save', { type: 'button', onclick: () => this.save() }, h('span.pill-label', 'save'));
    const top = h('header.ed-top',
      button('back', () => this.leave(), { class: 'quiet ed-back' }),
      this.nameButton,
      this.levels,
      h('div.ed-file', this.problemButton, short('chart file', 'file', () => this.openFile()),
        button('keys', () => this.keysSheet.showModal(), { class: 'quiet ed-keys-button' }), this.saveButton));

    this.over = h('canvas.ed-over', { 'aria-hidden': 'true' });
    this.canvas = h('canvas.ed-canvas', { 'aria-hidden': 'true' });
    this.track = h('div.ed-track', { tabIndex: 0, role: 'application', 'aria-label': 'chart timeline', 'aria-describedby': 'ed-help' }, this.canvas);
    const help = h('p.visually-hidden', { id: 'ed-help' },
      'space plays. left and right move the playhead. brackets step through notes. arrows move a selected note. your four game keys add notes. press keys for the whole list.');
    this.bindTrack();

    this.playButton = h('button.pill.primary.ed-play', { type: 'button', onclick: () => this.toggle() }, h('span.pill-label', 'play'));
    this.clock = h('output.ed-clock', { 'aria-label': 'position' });
    this.snapSelect = h('select.ed-snap', {
      'aria-label': 'snap to parts of a beat',
      onchange: () => this.setSnap(Number(this.snapSelect.value)),
    }, SNAPS.map((d) => h('option', { value: String(d) }, d ? `snap 1/${d}` : 'snap off')));
    this.snapSelect.value = String(this.division);
    this.clickButton = button('click', () => this.setSounds('click'), { 'aria-pressed': 'false', title: 'metronome' });
    this.hitsButton = short('hit sounds', 'hits', () => this.setSounds('hits'), { 'aria-pressed': 'true' });
    this.testButton = button('play from here', () => this.playtest(), { class: 'quiet ed-test' });
    const transport = h('div.ed-transport',
      this.playButton, this.clock, this.testButton,
      h('span.ed-space'),
      this.snapSelect,
      short('zoom out', '\u2212', () => this.zoom(1 / 1.6)), short('zoom in', '+', () => this.zoom(1.6)), short('whole piece', 'all', () => this.whole()),
      this.clickButton, this.hitsButton);

    this.summary = h('p.ed-summary');
    this.tools = {
      chord: button('chord', () => this.toggleChord(), { 'aria-pressed': 'false' }),
      glide: button('glide', () => this.toggleGlide(), { 'aria-pressed': 'false' }),
      shorter: button('shorter', () => this.stretch(-1), { 'aria-label': 'shorten the hold' }),
      longer: button('longer', () => this.stretch(1), { 'aria-label': 'lengthen the hold' }),
      copy: button('copy', () => this.copy()),
      paste: button('paste', () => this.paste()),
      remove: button('delete', () => this.remove()),
      undo: button('undo', () => this.undo()),
      redo: button('redo', () => this.redo()),
      pick: button('select', () => this.setPicking(!this.picking), { class: 'quiet ed-pick', 'aria-pressed': 'false' }),
    };
    const { undo, redo, ...rest } = this.tools;
    const bottom = h('footer.ed-bottom', transport,
      h('div.ed-selection', this.summary, h('div.ed-tools', Object.values(rest), h('span.ed-space'), undo, redo)));

    this.work = h('div.ed-work', top, h('div.ed-stage', this.over, this.track), bottom, help);

    this.loadingLine = h('p.ed-stage-word', { 'aria-live': 'polite' });
    this.loadingBar = h('i');
    this.loading = h('div.ed-blank', { hidden: true }, this.loadingLine, h('div.ed-progress', this.loadingBar),
      button('cancel', () => {
        this.abort?.abort();
        this.shell.back();
      }));
    this.emptyLine = h('h1', 'which piece?');
    this.emptyList = h('div.ed-pieces');
    this.empty = h('div.ed-blank', { hidden: true }, this.emptyLine, this.emptyList,
      h('button.pill', { type: 'button', onclick: () => this.shell.open('import', {}) }, h('span.pill-label', 'bring a piece')),
      button('back', () => this.shell.back()));

    this.buildSheets(button);
    this.node = h('section.screen.editor', { 'aria-label': 'refine a chart' }, this.work, this.loading, this.empty,
      this.pieceSheet, this.problemSheet, this.fileSheet, this.keysSheet, this.leaveSheet);
  }

  buildSheets(button) {
    const header = (title, sheet) => h('header', h('h2', title), button('done', () => sheet().close()));

    const field = (label) => {
      const input = h('input', { type: 'text', maxLength: 80, autocomplete: 'off' });
      input.spellcheck = false;
      input.addEventListener('change', () => {
        this.project.setMeta({ title: this.titleInput.value, composer: this.artistInput.value });
        input.value = label === 'title' ? this.project.meta.title : this.project.meta.composer;
      });
      return [input, h('label.ed-field', h('span', label), input)];
    };
    const [titleInput, titleField] = field('title');
    const [artistInput, artistField] = field('artist');
    Object.assign(this, { titleInput, artistInput });
    this.colours = colourChoice(() => this.project?.meta.palette, (palette) => {
      this.project.setMeta({ palette });
      this.shell.stage.setPalette(palette);
    });
    this.pieceSheet = dialog('ed-piece', header('the piece', () => this.pieceSheet),
      titleField, artistField,
      h('h3', 'two colours'), this.colours,
      h('h3', 'tempo and bar'), this.tempo.node);
    this.pieceSheet.addEventListener('close', () => {
      this.tempo.finishTapping(false);
      this.deck.pause();
    });
    // The game's own key handling stands aside while a sheet is open.
    this.pieceSheet.addEventListener('keydown', (e) => this.tempo.keyDown(e));

    this.problemList = h('ul.ed-problem-list');
    this.repairButton = h('button.pill', { type: 'button', onclick: () => this.repair() }, h('span.pill-label', 'repair'));
    this.repairLine = h('p.fine', { 'aria-live': 'polite' });
    this.problemSheet = dialog('ed-problem-sheet', header('problems', () => this.problemSheet), this.repairLine, this.problemList,
      h('div.sheet-actions', this.repairButton));

    this.chartInput = h('input.visually-hidden', {
      type: 'file', accept: '.json,application/json', tabIndex: -1, 'aria-hidden': 'true',
      onchange: async () => {
        const [file] = this.chartInput.files;
        this.chartInput.value = '';
        if (file) this.importChart(file.size > 4e6 ? '' : await file.text());
      },
    });
    this.fileLine = h('p.fine', { 'aria-live': 'polite' });
    this.forceButton = h('button.quiet', { type: 'button', hidden: true, onclick: () => this.importChart(this.pending, true) }, 'use it anyway');
    this.fileSheet = dialog('ed-file-sheet', header('chart file', () => this.fileSheet),
      h('p.lead', 'a chart file holds timing, keys and names. it never holds the audio.'),
      h('div.sheet-actions',
        h('button.pill', { type: 'button', onclick: () => this.exportChart() }, h('span.pill-label', 'save a chart file')),
        h('button.pill', { type: 'button', onclick: () => this.chartInput.click() }, h('span.pill-label', 'open a chart file'))),
      this.fileLine, this.forceButton, this.chartInput);

    const key = (name, does) => [h('dt', name), h('dd', does)];
    this.keyHints = h('dd');
    this.keysSheet = dialog('ed-keys', header('keys', () => this.keysSheet), h('dl',
      h('dt', 'add a note'), this.keyHints,
      key('space', 'play or pause'),
      key('left, right', 'move the playhead, with shift by a bar'),
      key('home, end', 'go to the start or the end'),
      key('[ and ]', 'select the note before or after, with shift several'),
      key('up, down', 'move the selected note across keys'),
      key('left, right', 'move the selected note in time'),
      key('shift left, right', 'shorten or lengthen its hold'),
      key('c, g', 'chord, glide'),
      key('q', 'snap the selection'),
      key('delete', 'remove'),
      key('cmd or ctrl', 'with z undo, with y redo, with c x v copy cut paste, with a all, with s save'),
      key('plus, minus, 0', 'zoom in, zoom out, whole piece'),
      key('s', 'next snap'),
      key('m, h', 'click, hit sounds'),
      key('p', 'play from here'),
      key('mouse', 'click to add, drag to move, drag an end to hold, drag empty space to select, right click to remove')));

    this.leaveSheet = dialog('ed-leave',
      h('h2', 'keep your changes?'),
      h('div.sheet-actions',
        h('button.pill', { type: 'button', autofocus: true, onclick: async () => {
          if (!(await this.save())) return;
          this.leaveSheet.close();
          this.shell.back();
        } }, h('span.pill-label', 'save and leave')),
        button('leave without saving', () => {
          this.leaveSheet.close();
          this.drop();
          this.shell.back();
        }),
        button('stay', () => this.leaveSheet.close())));
  }

  // { project } from the import screen, { id } of a kept piece, or nothing to carry on.
  show(params = {}) {
    this.active = true;
    this.shell.engine.stopPreview?.();
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onHidden);
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
    const keys = this.shell.store.settings.keys.map(keyName);
    this.keyHints.textContent = `${keys.join(' ')}, or 1 to 4. press along while it plays.`;
    this.hint = coarse() ? 'tap a lane to add a note, or a note to select it. while it plays, tap the lanes to write along.'
      : `click a lane to add a note. press play and tap ${keys.join(' ')} to write along.`;
    this.stale = true;

    if (params.project) this.adopt(params.project);
    else if (params.id && params.id !== this.project?.id) this.openKept(params.id);
    else if (this.project) this.resume(true);
    else this.showEmpty();
  }

  hide() {
    this.suspend();
    for (const sheet of [this.pieceSheet, this.problemSheet, this.fileSheet, this.keysSheet, this.leaveSheet]) if (sheet.open) sheet.close();
  }

  // Also used when the game takes the screen without saying so.
  suspend() {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.endGesture(true);
    this.liftAll();
    this.deck.pause();
    this.abort?.abort();
    this.abort = null;
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onHidden);
  }

  place() {
    this.stale = true;
  }

  face(name) {
    this.work.hidden = name !== 'work';
    this.loading.hidden = name !== 'loading';
    this.empty.hidden = name !== 'empty';
  }

  async showEmpty(message = 'which piece?') {
    this.face('empty');
    this.emptyLine.textContent = message;
    const songs = await this.shell.vault.listSongs().catch(() => []);
    this.emptyList.replaceChildren(...songs.map((song) => h('button.quiet', { type: 'button', onclick: () => this.openKept(song.id) }, song.entry.title)));
  }

  async openKept(id) {
    const draft = this.drafts.get(id);
    if (draft) {
      this.drafts.delete(id);
      this.adopt(draft);
      return;
    }
    this.setAside();
    this.face('loading');
    this.loadingLine.textContent = 'opening the file';
    this.loadingBar.style.transform = 'scaleX(0)';
    const abort = new AbortController();
    this.abort = abort;
    try {
      const kept = await this.shell.vault.getSong(id);
      if (!kept) throw new Error('that piece is no longer on this device.');
      const project = await workshop.reopen(kept, (fraction, label) => {
        this.loadingBar.style.transform = `scaleX(${fraction})`;
        if (this.loadingLine.textContent !== label) this.loadingLine.textContent = label;
      }, { ctx: this.shell.engine.ctx ?? undefined, signal: abort.signal });
      if (this.abort !== abort || abort.signal.aborted) return;
      this.adopt(project);
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error(error);
      this.showEmpty(error.message);
    }
  }

  // Unsaved work is never thrown away just because another piece was opened.
  setAside() {
    if (this.project?.dirty) this.drafts.set(this.project.id, this.project);
    this.drop();
  }

  drop() {
    this.unsubscribe?.();
    this.project = null;
    this.deck.load(null);
    this.selection.clear();
    this.testing = null;
  }

  adopt(project) {
    if (project !== this.project) this.setAside();
    this.unsubscribe?.();
    this.project = project;
    // The names as kept on this device, to tell a rename made elsewhere from one made here.
    if (!project.dirty) project.stored = named(project.meta);
    this.drafts.delete(project.id);
    this.unsubscribe = project.subscribe(() => this.changed());
    this.deck.load(project.buffer);
    this.gain = peakGain(project.analysis.peaks);
    this.tempo.bind(project);
    this.selection.clear();
    this.view = { start: 0, pps: 0 };
    this.follow = true;
    this.face('work');
    this.changed();
    this.resume();
  }

  // Back on the same piece, at the same place.
  async resume(refresh = false) {
    const { project } = this;
    this.face('work');
    this.stale = true;
    this.dress();
    if (this.testing) {
      const { time, start, pps } = this.testing;
      this.testing = null;
      this.deck.held = time;
      Object.assign(this.view, { start, pps });
    }
    this.measure();
    this.updateAll = true;
    this.track.focus({ preventScroll: true, focusVisible: false });
    if (!refresh) return;
    // It may have been renamed or removed on the import screen since it was opened.
    const kept = await this.shell.vault.getSong(project.id).catch(() => undefined);
    if (project !== this.project || kept === undefined) return;
    if (!kept) {
      if (project.dirty) return;
      this.drop();
      this.showEmpty();
    } else if (project.stored !== named(kept.chart)) {
      const clean = !project.dirty;
      project.setMeta({ title: kept.chart.title, composer: kept.chart.composer });
      project.stored = named(kept.chart);
      if (clean) project.saved();
    }
  }

  dress() {
    const { project } = this;
    this.shell.stage.setPalette(project.meta.palette);
    this.shell.dress({ id: project.id, bpm: project.bpm, palette: project.meta.palette, motif: project.meta.motif });
  }

  changed() {
    const { project } = this;
    if (this.selection.size) {
      const present = new Set(project.notes().map((n) => n.id));
      for (const id of this.selection) if (!present.has(id)) this.selection.delete(id);
    }
    this.longest = null;
    this.stale = true;
    this.overStale = true;
    this.updateAll = true;
    this.checkAt = performance.now() + 120;
    this.painted = null;
  }

  // Buttons and words, once per frame at most however much changed.
  update() {
    const { project, tools, selection } = this;
    this.updateAll = false;
    const { title, composer } = project.meta;
    this.nameTitle.textContent = title;
    this.nameBy.textContent = composer;
    this.nameButton.setAttribute('aria-label', `${title}${composer ? `, ${composer}` : ''}. change the name, colours or tempo`);
    this.levelButtons.forEach((node, i) => {
      const on = LEVELS[i] === project.level;
      node.setAttribute('aria-checked', String(on));
      node.tabIndex = on ? 0 : -1;
    });
    const dirty = project.dirty;
    this.saveButton.disabled = !dirty;
    this.saveButton.firstChild.textContent = dirty ? 'save' : 'saved';
    const picked = this.picked();
    const one = picked.length === 1 ? picked[0] : null;
    const chorded = picked.length > 0 && picked.every((n) => n.chord);
    const gliding = picked.some((n) => n.glide) && picked.every((n) => n.glide || n.chord);
    tools.chord.disabled = !picked.length;
    tools.chord.setAttribute('aria-pressed', String(chorded));
    tools.glide.disabled = !(gliding || (picked.length > 1 && picked[picked.length - 1].time - picked[0].time > 0.001));
    tools.glide.setAttribute('aria-pressed', String(gliding));
    for (const name of ['shorter', 'longer', 'copy', 'remove']) tools[name].disabled = !selection.size;
    tools.shorter.disabled ||= picked.every((n) => !n.duration);
    tools.paste.disabled = !this.clipboard.length;
    tools.undo.disabled = !project.canUndo;
    tools.redo.disabled = !project.canRedo;
    this.summary.textContent = picked.length ? this.describe(picked, one) : this.hint;
    if (this.pieceSheet.open) {
      this.tempo.sync();
      this.colours.sync();
    }
  }

  picked() {
    return this.selection.size ? this.project.notes().filter((n) => this.selection.has(n.id)) : [];
  }

  // "bar 3, beat 2.5"
  barOf(time) {
    const { beats, downbeat } = this.project;
    const i = beatAt(beats, time + 0.002);
    if (i < 0) return 'before the first beat';
    const length = (beats[i + 1] ?? beats[i] + 60 / this.project.bpm) - beats[i];
    const beat = inBar(i, downbeat) + 1 + Math.max(0, time - beats[i]) / length;
    const bar = Math.floor((i - downbeat) / 4) + 1;
    return `${bar < 1 ? 'pickup' : `bar ${bar}`}, beat ${Math.round(beat * 100) / 100}`;
  }

  describe(picked = this.picked(), one = picked.length === 1 ? picked[0] : null) {
    if (!picked.length) return 'nothing selected';
    if (!one) return `${picked.length} notes selected, from ${stamp(picked[0].time)} to ${stamp(picked[picked.length - 1].time)}`;
    const letter = keyName(this.shell.store.settings.keys[one.lane]);
    const words = [`key ${one.lane + 1} (${letter}) at ${stamp(one.time)}`, this.barOf(one.time)];
    if (one.duration) words.push(`held ${one.duration.toFixed(2)} seconds`);
    if (one.chord) words.push('in a chord');
    if (one.glide) words.push('in a glide');
    if (this.flagged.has(one.id)) words.push('has a problem');
    return words.join(', ');
  }

  say() {
    this.update();
    this.shell.say(this.describe());
  }

  check() {
    this.checkAt = 0;
    this.problems = this.project.check();
    this.flagged = new Set(this.problems.map((p) => p.id));
    const n = this.problems.length;
    this.problemButton.textContent = n ? plural(n, 'problem') : 'no problems';
    this.problemButton.disabled = !n;
    this.stale = true;
    this.updateAll = true;
  }

  // ---- time and place ----

  measure() {
    const width = this.canvas.parentNode.clientWidth;
    const height = this.canvas.parentNode.clientHeight;
    if (!width || !height) return;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    this.overWidth = this.over.clientWidth;
    this.overHeight = this.over.clientHeight;
    this.over.width = Math.round(this.overWidth * this.ratio);
    this.over.height = Math.round(this.overHeight * this.ratio);
    this.waveHeight = Math.round(clamp(height * 0.24, 34, 150));
    this.lanesTop = RULER + this.waveHeight + 4;
    this.laneHeight = (height - this.lanesTop) / 4;
    this.paint = null;
    this.overStale = true;
    this.stale = true;
    if (!this.project) return;
    if (!this.view.pps) {
      // A few bars at a time, and a little room before the first note.
      this.view.pps = Math.max(width / this.project.duration, width / (width < 760 ? 5 : 10));
      this.view.start = this.deck.held - (width * 0.2) / this.view.pps;
    }
    this.limit();
  }

  xOf(time) {
    return (time - this.view.start) * this.view.pps;
  }

  timeOf(x) {
    return this.view.start + x / this.view.pps;
  }

  limit() {
    const { view, width } = this;
    view.pps = clamp(view.pps, width / this.project.duration, CLOSEST_ZOOM);
    const span = width / view.pps;
    const least = -34 / view.pps;
    view.start = clamp(view.start, least, Math.max(least, this.project.duration - span * 0.6));
    this.stale = true;
  }

  zoomAt(x, factor) {
    const time = this.timeOf(x);
    this.view.pps = clamp(this.view.pps * factor, this.width / this.project.duration, CLOSEST_ZOOM);
    this.view.start = time - x / this.view.pps;
    this.limit();
  }

  // Around the playhead where it is in view, else around the middle.
  zoom(factor) {
    const x = this.xOf(this.deck.time());
    this.zoomAt(x > 0 && x < this.width ? x : this.width / 2, factor);
  }

  whole() {
    this.view.pps = this.width / this.project.duration;
    this.view.start = 0;
    this.limit();
  }

  reveal(time) {
    const x = this.xOf(time);
    if (x < 36 || x > this.width - 36) {
      this.view.start = time - (this.width * 0.3) / this.view.pps;
      this.limit();
    }
    this.stale = true;
  }

  seek(time) {
    this.follow = true;
    this.deck.seek(time);
    this.reveal(this.deck.held);
  }

  toggle() {
    if (this.deck.playing) {
      this.liftAll();
      this.deck.pause();
    } else {
      this.follow = true;
      this.deck.cue = this.cue;
      this.reveal(this.deck.held);
      this.deck.play();
    }
    this.stale = true;
  }

  cue(from, to, emit) {
    if (this.click) clickBeats(this.project, from, to, emit);
    if (!this.hits) return;
    const notes = this.project.notes();
    for (let i = firstFrom(notes, from); i < notes.length && notes[i].time < to; i += 1) emit(notes[i].time, `contact${notes[i].lane}`, 0.55);
  }

  setSounds(which) {
    this[which] = !this[which];
    (which === 'click' ? this.clickButton : this.hitsButton).setAttribute('aria-pressed', String(this[which]));
    if (this.deck.playing) this.deck.play(this.deck.time());
    this.shell.say(`${which === 'click' ? 'click' : 'hit sounds'} ${this[which] ? 'on' : 'off'}`);
  }

  setSnap(division) {
    this.division = division;
    this.snapSelect.value = String(division);
    this.stale = true;
  }

  setPicking(on) {
    this.picking = on;
    this.tools.pick.setAttribute('aria-pressed', String(on));
    this.shell.say(on ? 'selecting: drag to draw a box, tap notes to add them' : 'adding notes');
  }

  setLevel(level) {
    if (level === this.project.level) return;
    this.endGesture(true);
    this.liftAll();
    this.selection.clear();
    this.project.setLevel(level);
    this.check();
    this.shell.sound('notch', { level: 0.3 });
    this.shell.say(`${level}, ${plural(this.project.notes().length, 'note')}`);
  }

  snap(time) {
    return this.project.snap(time, this.division);
  }

  // One step of the grid around `time`, in seconds.
  step(time) {
    const { beats, bpm } = this.project;
    const i = clamp(beatAt(beats, time + 0.002), 0, Math.max(0, beats.length - 2));
    const length = beats.length > 1 ? beats[i + 1] - beats[i] : 60 / bpm;
    return this.division ? length / this.division : 0.01;
  }

  // ---- editing ----

  select(ids, additive = false) {
    if (!additive) this.selection.clear();
    for (const id of ids) this.selection.add(id);
    this.updateAll = true;
    this.stale = true;
  }

  addAt(time, lane) {
    const id = this.project.add({ time: this.snap(time), lane });
    this.select([id]);
    this.shell.sound('place', { level: 0.35 });
    this.say();
  }

  // A key or a finger going down while writing along, or with the playhead still.
  press(code, lane, at) {
    const { deck, project } = this;
    const habit = (this.shell.store.settings.habit || 0) / 1000;
    const time = this.snap(deck.playing ? clamp(deck.timeAt(at) - habit, 0, deck.duration) : deck.held);
    const first = !this.held.size;
    if (first) project.begin();
    const id = project.add({ time, lane });
    this.held.set(code, { id, time, down: at, playing: deck.playing });
    if (deck.playing) return;
    this.select([id], !first);
    this.reveal(time);
    this.shell.sound('place', { level: 0.35 });
  }

  lift(code, at) {
    const key = this.held.get(code);
    if (!key) return;
    this.held.delete(code);
    if (key.playing && this.deck.playing && (at - key.down) / 1000 >= HOLD_AFTER) {
      const end = this.snap(this.deck.timeAt(at) - (this.shell.store.settings.habit || 0) / 1000);
      if (end > key.time) this.project.resize(key.id, end - key.time);
    }
    if (this.held.size) return;
    this.project.end();
    if (!key.playing) this.say();
  }

  liftAll() {
    this.writing.clear();
    for (const code of [...this.held.keys()]) this.lift(code, performance.now());
  }

  remove() {
    if (!this.selection.size) return;
    const count = this.project.remove([...this.selection]);
    this.selection.clear();
    this.shell.sound('tick', { level: 0.35 });
    this.shell.say(`${plural(count, 'note')} removed`);
  }

  copy() {
    if (!this.selection.size) return;
    this.clipboard = this.project.copy([...this.selection]);
    this.updateAll = true;
    this.shell.say(`${plural(this.clipboard.length, 'note')} copied`);
  }

  paste() {
    if (!this.clipboard.length) return;
    const time = this.snap(this.deck.time());
    const ids = this.project.paste(this.clipboard, time);
    this.select(ids);
    this.reveal(time);
    this.shell.say(`${plural(ids.length, 'note')} pasted at ${stamp(time)}`);
  }

  undo() {
    this.endGesture(true);
    this.liftAll();
    if (this.project.undo()) this.shell.say('undone');
  }

  redo() {
    this.endGesture(true);
    if (this.project.redo()) this.shell.say('done again');
  }

  toggleChord() {
    const picked = this.picked();
    if (!picked.length) return;
    const on = !picked.every((n) => n.chord);
    const { project } = this;
    const made = [];
    const done = new Set();
    project.begin();
    for (const note of picked) {
      if (done.has(note.id) || (on && note.chord)) continue;
      if (on) made.push(project.chord(note.id, true));
      else if (note.chord) {
        // Keeps the note chosen first and takes away the other.
        const partner = project.notes().find((n) => n.chord === note.chord && n.id !== note.id);
        if (partner) done.add(partner.id);
        project.chord(note.id, false);
      }
    }
    project.end();
    this.select(made.filter(Boolean), true);
    this.say();
  }

  toggleGlide() {
    const picked = this.picked();
    if (!picked.length) return;
    if (picked.some((n) => n.glide) && picked.every((n) => n.glide || n.chord)) {
      const groups = new Set(picked.map((n) => n.glide).filter(Boolean));
      this.project.glide(this.project.notes().filter((n) => groups.has(n.glide)).map((n) => n.id), false);
    } else {
      // A finger glides through one note at a time, so a chord lends only one of its two.
      const path = picked.filter((n, i) => !i || n.time - picked[i - 1].time > 0.001);
      if (path.length < 2) return;
      this.project.glide(path.map((n) => n.id), true);
    }
    this.say();
  }

  // Lengthens or shortens every selected hold by one step; a tap grows into a hold.
  stretch(direction) {
    const picked = this.picked();
    if (!picked.length) return;
    this.project.begin();
    for (const note of picked) {
      const by = this.division ? this.step(note.time) : 0.05;
      const length = note.duration ? note.duration + direction * by : direction > 0 ? Math.max(by, 0.1) : 0;
      this.project.resize(note.id, length);
    }
    this.project.end();
    this.say();
  }

  nudge(direction) {
    const first = this.picked()[0];
    if (!first) return;
    const step = this.step(first.time + (direction < 0 ? -0.004 : 0.004));
    let to = this.snap(first.time + direction * step);
    if (!this.division) to = first.time + direction * step;
    this.project.move([...this.selection], { time: to - first.time });
    this.reveal(this.picked()[0].time);
    this.say();
  }

  shiftLane(direction) {
    this.project.move([...this.selection], { lane: direction });
    this.say();
  }

  // The note before or after the selection, or the playhead.
  walk(direction, additive) {
    const notes = this.project.notes();
    if (!notes.length) return;
    let i;
    const current = this.cursorId !== undefined && this.selection.has(this.cursorId) ? notes.findIndex((n) => n.id === this.cursorId) : -1;
    if (current >= 0) i = current + direction;
    else if (this.selection.size) {
      const picked = this.picked();
      i = notes.indexOf(direction > 0 ? picked[picked.length - 1] : picked[0]) + direction;
    } else {
      i = firstFrom(notes, this.deck.time() - 0.002);
      if (direction < 0) i -= 1;
    }
    const note = notes[clamp(i, 0, notes.length - 1)];
    this.cursorId = note.id;
    this.select([note.id], additive);
    this.deck.pause();
    this.deck.held = note.time;
    this.reveal(note.time);
    this.shell.sound('tick', { level: 0.25 });
    this.say();
  }

  // ---- pointer ----

  bindTrack() {
    const track = this.track;
    track.addEventListener('pointerdown', (e) => this.pointerDown(e));
    track.addEventListener('pointermove', (e) => this.pointerMove(e));
    track.addEventListener('pointerup', (e) => this.pointerUp(e));
    track.addEventListener('pointercancel', (e) => this.pointerUp(e, true));
    track.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    track.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.pointerType === 'touch') return;
      const hit = this.hit(e.offsetX, e.offsetY, false);
      if (!hit) return;
      this.project.remove(this.selection.has(hit.note.id) ? [...this.selection] : hit.note.id);
      this.shell.sound('tick', { level: 0.35 });
    });
    let scrubbing = false;
    const overview = (e) => {
      const time = (e.offsetX / this.overWidth) * this.project.duration;
      this.follow = true;
      this.deck.held = clamp(time, 0, this.project.duration - 0.01);
      this.view.start = time - (this.width * 0.5) / this.view.pps;
      this.limit();
    };
    this.over.addEventListener('pointerdown', (e) => {
      this.over.setPointerCapture(e.pointerId);
      scrubbing = { resume: this.deck.playing };
      this.deck.pause();
      overview(e);
    });
    this.over.addEventListener('pointermove', (e) => scrubbing && overview(e));
    for (const type of ['pointerup', 'pointercancel']) {
      this.over.addEventListener(type, () => {
        if (scrubbing?.resume) this.deck.play();
        scrubbing = false;
      });
    }
  }

  laneAt(y) {
    return clamp(Math.floor((y - this.lanesTop) / this.laneHeight), 0, 3);
  }

  get noteWidth() {
    return clamp(this.view.pps * 0.075, 3, 16);
  }

  get longestHold() {
    if (this.longest === null) this.longest = this.project.notes().reduce((m, n) => Math.max(m, n.duration), 0);
    return this.longest;
  }

  // The note under a point, and whether its end was caught.
  hit(x, y, touch) {
    if (y < this.lanesTop) return null;
    const lane = this.laneAt(y);
    const reach = touch ? 22 : 9;
    const width = this.noteWidth;
    const notes = this.project.notes();
    let found = null;
    let score = Infinity;
    for (let i = firstFrom(notes, this.timeOf(x - reach - width) - this.longestHold); i < notes.length; i += 1) {
      const note = notes[i];
      if (note.lane !== lane) continue;
      const head = this.xOf(note.time);
      if (head - reach - width > x) break;
      const end = this.xOf(note.time + note.duration);
      const handle = note.duration ? end : this.selection.has(note.id) ? head + width / 2 + 9 : null;
      let part = null;
      let apart = Math.abs(x - head);
      if (handle !== null && Math.abs(x - handle) <= reach && Math.abs(x - handle) < apart) {
        part = 'end';
        apart = Math.abs(x - handle);
      } else if (apart <= Math.max(width / 2 + 1, reach)) part = 'head';
      else if (note.duration && x > head && x < end) {
        part = 'head';
        apart = reach + 1;
      }
      if (part && apart < score) {
        found = { note, part };
        score = apart;
      }
    }
    return found;
  }

  pointerDown(event) {
    if (!this.project || event.button === 2) return;
    event.preventDefault();
    this.track.focus({ preventScroll: true, focusVisible: false });
    this.track.setPointerCapture(event.pointerId);
    const x = event.offsetX;
    const y = event.offsetY;
    const touch = event.pointerType === 'touch';
    // While the music plays, every finger on a lane writes, however many there are.
    if (touch && this.deck.playing && !this.picking && y >= this.lanesTop && !this.pointers.size) {
      const code = `touch${event.pointerId}`;
      this.writing.set(event.pointerId, code);
      this.press(code, this.laneAt(y), event.timeStamp);
      return;
    }
    this.pointers.set(event.pointerId, { x, y });

    if (this.pointers.size === 2) {
      // A second finger turns whatever the first began into a pinch.
      this.endGesture(true);
      const [a, b] = this.pointers.values();
      this.gesture = { kind: 'pinch', apart: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), pps: this.view.pps, time: this.timeOf((a.x + b.x) / 2) };
      return;
    }
    if (this.pointers.size > 2) return;

    const base = { id: event.pointerId, x, y, touch, moved: false };
    if (event.button === 1) this.gesture = { ...base, kind: 'pan', start: this.view.start };
    else if (y < this.lanesTop) {
      this.gesture = { ...base, kind: 'scrub', resume: this.deck.playing };
      this.deck.pause();
      this.follow = true;
      this.deck.held = clamp(this.timeOf(x), 0, this.project.duration - 0.01);
      this.stale = true;
    } else {
      const hit = this.hit(x, y, touch);
      const additive = event.shiftKey || event.metaKey || event.ctrlKey || (touch && this.picking);
      // A finger moves only what is already chosen, so that scrolling never drags a note along.
      if (hit && (!touch || this.picking || this.selection.has(hit.note.id))) {
        const { note } = hit;
        this.cursorId = note.id;
        if (additive && this.selection.has(note.id) && hit.part !== 'end') {
          this.selection.delete(note.id);
          this.updateAll = true;
          this.stale = true;
          return;
        }
        if (!this.selection.has(note.id)) this.select([note.id], additive);
        this.gesture = { ...base, kind: hit.part === 'end' || event.altKey ? 'resize' : 'move', note, lane: this.laneAt(y) };
        this.say();
      } else {
        this.gesture = { ...base, kind: 'pending', additive, button: event.button, on: hit?.note.id };
        if (touch && !this.picking) {
          this.gesture.timer = setTimeout(() => {
            if (this.gesture?.kind === 'pending') this.startBox(this.gesture);
          }, LONG_PRESS);
        }
      }
    }
  }

  startBox(from) {
    clearTimeout(from.timer);
    this.gesture = { ...from, kind: 'box', toX: from.x, toY: from.y, time: this.timeOf(from.x), before: new Set(from.additive ? this.selection : []) };
    this.select([...this.gesture.before]);
  }

  pointerMove(event) {
    const point = this.pointers.get(event.pointerId);
    if (!point) {
      if (event.pointerType === 'mouse' && this.project) this.hover(event.offsetX, event.offsetY);
      return;
    }
    point.x = event.offsetX;
    point.y = event.offsetY;
    let g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (this.pointers.size < 2) return;
      const [a, b] = this.pointers.values();
      this.view.pps = clamp((g.pps * Math.hypot(a.x - b.x, a.y - b.y)) / g.apart, this.width / this.project.duration, CLOSEST_ZOOM);
      this.view.start = g.time - (a.x + b.x) / 2 / this.view.pps;
      this.follow = false;
      this.limit();
      return;
    }
    if (g.id !== event.pointerId) return;
    const dx = point.x - g.x;
    const dy = point.y - g.y;
    if (!g.moved && Math.hypot(dx, dy) < (g.touch ? 9 : 4) && g.kind !== 'scrub') return;
    g.moved = true;
    if (g.kind === 'pending') {
      if (g.touch && !this.picking) {
        clearTimeout(g.timer);
        this.gesture = { ...g, kind: 'pan', start: this.view.start };
      } else this.startBox(g);
      g = this.gesture;
    }
    if (g.kind === 'pan') {
      this.follow = false;
      this.view.start = g.start - dx / this.view.pps;
      this.limit();
    } else if (g.kind === 'scrub') {
      this.deck.held = clamp(this.timeOf(point.x), 0, this.project.duration - 0.01);
      // Dragging to the edge carries the view along.
      if (point.x < 24 || point.x > this.width - 24) {
        this.view.start += (point.x < 24 ? -8 : 8) / this.view.pps;
        this.limit();
      }
      this.stale = true;
    } else if (g.kind === 'box') {
      g.toX = point.x;
      g.toY = point.y;
      this.boxSelect(g);
    } else if (g.kind === 'move' || g.kind === 'resize') this.drag(g, dx, point.y);
  }

  // Each move starts again from where the drag began, so the whole drag is one step of undo.
  drag(g, dx, y) {
    const { project } = this;
    if (g.open) project.cancel();
    project.begin();
    g.open = true;
    const by = dx / this.view.pps;
    if (g.kind === 'move') {
      const to = this.snap(g.note.time + by);
      const lane = this.laneAt(y) - g.lane;
      project.move([...this.selection], { time: to - g.note.time, lane });
      if (g.to !== undefined && (g.to !== to || g.across !== lane)) this.shell.sound('notch', { level: 0.12 });
      g.to = to;
      g.across = lane;
    } else {
      const end = g.note.time + g.note.duration;
      const change = this.snap(end + by) - end;
      for (const note of this.picked()) project.resize(note.id, Math.max(0, note.duration + change));
    }
  }

  boxSelect(g) {
    const left = Math.min(this.xOf(g.time), g.toX);
    const right = Math.max(this.xOf(g.time), g.toX);
    const top = Math.min(g.y, g.toY);
    const bottom = Math.max(g.y, g.toY);
    this.selection = new Set(g.before);
    const notes = this.project.notes();
    for (let i = firstFrom(notes, this.timeOf(left) - this.longestHold - 0.05); i < notes.length; i += 1) {
      const note = notes[i];
      const x = this.xOf(note.time);
      if (x > right) break;
      const middle = this.lanesTop + (note.lane + 0.5) * this.laneHeight;
      if (this.xOf(note.time + note.duration) >= left && middle >= top && middle <= bottom) this.selection.add(note.id);
    }
    this.updateAll = true;
    this.stale = true;
  }

  pointerUp(event, cancelled = false) {
    const code = this.writing.get(event.pointerId);
    if (code) {
      this.writing.delete(event.pointerId);
      this.lift(code, event.timeStamp);
      return;
    }
    if (!this.pointers.delete(event.pointerId)) return;
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (this.pointers.size < 2) this.gesture = null;
      return;
    }
    if (g.id !== event.pointerId) return;
    if (g.kind === 'pending' && !cancelled && g.button === 0) {
      clearTimeout(g.timer);
      this.gesture = null;
      if (g.on !== undefined) {
        this.cursorId = g.on;
        this.select([g.on]);
        this.shell.sound('tick', { level: 0.25 });
        this.say();
        return;
      }
      // A click on empty space lets go of a larger selection before it adds anything.
      if (this.selection.size > 1) {
        this.select([]);
        this.say();
      } else this.addAt(this.timeOf(g.x), this.laneAt(g.y));
      return;
    }
    this.endGesture(cancelled);
  }

  endGesture(cancelled = false) {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    clearTimeout(g.timer);
    if (g.kind === 'scrub') {
      if (g.resume && !cancelled) this.deck.play();
      else if (!cancelled) this.shell.say(stamp(this.deck.held));
    } else if (g.open) {
      if (cancelled) this.project.cancel();
      else {
        this.project.end();
        this.say();
      }
    } else if (g.kind === 'box') this.say();
    this.stale = true;
  }

  hover(x, y) {
    if (this.gesture) return;
    const hit = this.hit(x, y, false);
    const cursor = y < this.lanesTop ? 'ew-resize' : !hit ? 'crosshair' : hit.part === 'end' ? 'col-resize' : 'grab';
    if (this.cursorShown !== cursor) this.track.style.cursor = this.cursorShown = cursor;
  }

  wheel(event) {
    if (!this.project) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    if (!event.ctrlKey && !event.metaKey && (event.shiftKey || Math.abs(dx) > Math.abs(dy))) {
      this.follow = false;
      this.view.start += (dx || dy) / this.view.pps;
      this.limit();
    } else this.zoomAt(event.offsetX, Math.exp(-dy * (event.ctrlKey ? 0.01 : 0.0022)));
  }

  // ---- keyboard ----

  keyDown(event) {
    if (!this.node.classList.contains('on') || !this.active) return false;
    const { target, code, key } = event;
    const used = () => {
      event.preventDefault();
      return true;
    };
    if (target.matches?.('input, select, textarea')) {
      if (key !== 'Escape') return false;
      target.blur();
      return used();
    }
    if (!this.project || this.work.hidden) return false;
    const mod = event.metaKey || event.ctrlKey;
    if (mod) {
      const run = {
        KeyZ: () => (event.shiftKey ? this.redo() : this.undo()),
        KeyY: () => this.redo(),
        KeyC: () => this.copy(),
        KeyX: () => {
          this.copy();
          this.remove();
        },
        KeyV: () => this.paste(),
        KeyA: () => {
          this.select(this.project.notes().map((n) => n.id));
          this.say();
        },
        KeyS: () => this.save(),
      }[code];
      if (!run) return false;
      run();
      return used();
    }
    if (event.altKey) return false;

    let lane = this.shell.store.settings.keys.indexOf(code);
    if (lane < 0) lane = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(code);
    if (lane >= 0) {
      if (!event.repeat && !this.held.has(code)) this.press(code, lane, event.timeStamp);
      return used();
    }
    // A button reached by keyboard keeps its own space bar.
    if (key === ' ') {
      if (target.matches?.('button:focus-visible')) return false;
      if (!event.repeat) this.toggle();
      return used();
    }
    const some = this.selection.size > 0;
    const across = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    if (across) {
      if (some && event.shiftKey) this.stretch(across);
      else if (some) this.nudge(across);
      else {
        const now = this.deck.time();
        const by = event.shiftKey ? (240 / this.project.bpm) : this.division ? this.step(now + across * 0.004) : 0.1;
        const to = event.shiftKey || !this.division ? now + across * by : this.snap(now + across * by);
        this.seek(to);
        this.shell.say(`${stamp(this.deck.held)}, ${this.barOf(this.deck.held)}`);
      }
      return used();
    }
    const run = {
      ArrowUp: () => (some ? this.shiftLane(-1) : this.walk(-1)),
      ArrowDown: () => (some ? this.shiftLane(1) : this.walk(1)),
      Home: () => this.seek(0),
      End: () => this.seek(this.project.duration),
      Delete: () => this.remove(),
      Backspace: () => this.remove(),
    }[key] ?? {
      BracketLeft: () => this.walk(-1, event.shiftKey),
      BracketRight: () => this.walk(1, event.shiftKey),
      Equal: () => this.zoom(1.4),
      NumpadAdd: () => this.zoom(1.4),
      Minus: () => this.zoom(1 / 1.4),
      NumpadSubtract: () => this.zoom(1 / 1.4),
      Digit0: () => this.whole(),
      KeyC: () => this.toggleChord(),
      KeyG: () => this.toggleGlide(),
      KeyQ: () => {
        const moved = this.project.quantise([...this.selection], this.division);
        this.shell.say(`${plural(moved, 'note')} snapped`);
      },
      KeyS: () => {
        this.setSnap(SNAPS[(SNAPS.indexOf(this.division) + (event.shiftKey ? SNAPS.length - 1 : 1)) % SNAPS.length]);
        this.shell.say(this.division ? `snap 1/${this.division} of a beat` : 'snap off');
      },
      KeyM: () => this.setSounds('click'),
      KeyH: () => this.setSounds('hits'),
      KeyP: () => this.playtest(),
    }[code];
    if (run) {
      run();
      return used();
    }
    if (key !== 'Escape') return false;
    if (some) {
      this.select([]);
      this.say();
      return used();
    }
    if (!this.project.dirty) return false;
    this.leaveSheet.showModal();
    return used();
  }

  // ---- sheets ----

  leave() {
    if (this.project?.dirty) this.leaveSheet.showModal();
    else this.shell.back();
  }

  openPiece() {
    this.deck.pause();
    this.titleInput.value = this.project.meta.title;
    this.artistInput.value = this.project.meta.composer;
    this.colours.sync();
    this.tempo.sync();
    this.pieceSheet.showModal();
  }

  openProblems() {
    this.check();
    this.repairLine.textContent = `${this.project.level}. choose one to go to it.`;
    this.renderProblems();
    this.problemSheet.showModal();
  }

  renderProblems() {
    const most = 200;
    const rows = this.problems.slice(0, most).map((problem) => h('li', h('button.quiet', { type: 'button', onclick: () => this.jump(problem) }, problem.text)));
    if (this.problems.length > most) rows.push(h('li.fine', `and ${this.problems.length - most} more.`));
    this.problemList.replaceChildren(...rows);
    this.repairButton.disabled = !this.problems.length;
  }

  jump(problem) {
    this.problemSheet.close();
    this.deck.pause();
    this.follow = true;
    this.deck.held = clamp(problem.time, 0, this.project.duration - 0.01);
    this.view.pps = Math.max(this.view.pps, this.width / 6);
    this.view.start = problem.time - (this.width * 0.4) / this.view.pps;
    this.limit();
    this.cursorId = problem.id;
    this.select(problem.id === undefined ? [] : [problem.id]);
    this.track.focus({ preventScroll: true });
    this.shell.say(problem.text);
  }

  repair() {
    const fixed = this.project.repair();
    this.check();
    this.repairLine.textContent = `${fixed ? `mended ${plural(fixed, 'thing')}.` : 'nothing could be mended safely.'} ${this.problems.length
      ? `${plural(this.problems.length, 'problem')} left, for you to decide.` : 'no problems left.'}`;
    this.renderProblems();
  }

  openFile() {
    this.fileLine.textContent = '';
    this.forceButton.hidden = true;
    this.fileSheet.showModal();
  }

  exportChart() {
    this.shell.download(new Blob([this.project.export()], { type: 'application/json' }), fileName(this.project.meta.title));
    this.fileLine.textContent = 'chart file saved. it holds no audio.';
  }

  importChart(text, force = false) {
    const result = this.project.import(text, { force });
    this.forceButton.hidden = !result.mismatch || result.ok;
    this.pending = result.mismatch && !result.ok ? text : null;
    if (!result.ok) {
      this.fileLine.textContent = result.reason;
      return;
    }
    this.tempo.written = this.tempo.grid;
    this.dress();
    const left = result.dropped ? ` ${plural(result.dropped, 'note')} fell past the end of this piece and were left out.` : '';
    this.fileLine.textContent = `chart opened. undo brings the old one back.${left}`;
  }

  async save() {
    const { project } = this;
    if (!project || this.saving) return false;
    this.saving = true;
    this.liftAll();
    try {
      await keep(this.shell, project);
      project.stored = named(project.meta);
      this.shell.notice({ title: 'saved', line: project.meta.title });
      return true;
    } catch (error) {
      console.error(error);
      this.shell.notice({ title: 'not saved', line: error.name === 'VaultError' ? error.message : 'try again, or save a chart file' });
      return false;
    } finally {
      this.saving = false;
      this.updateAll = true;
    }
  }

  // Plays what is on the screen, saved or not, from the playhead. Nothing is recorded.
  async playtest() {
    const { project, shell } = this;
    if (!project || this.testing) return;
    this.endGesture(true);
    this.liftAll();
    const from = this.deck.time();
    const notes = project.notes();
    if (firstFrom(notes, from - 0.001) >= notes.length) {
      shell.notice({ title: 'no notes after here', line: 'move the playhead earlier' });
      return;
    }
    this.deck.pause();
    this.deck.held = from;
    const { chart, entry } = project.toSong();
    const loaded = { data: unpackSong(chart), backing: { buffer: project.buffer, start: 0 }, piano: [] };
    forget(shell.engine, project.id);
    shell.engine.songs.set(project.id, Promise.resolve(loaded));
    this.testing = { time: from, start: this.view.start, pps: this.view.pps };
    try {
      await shell.play(entry, project.level, { mode: 'practice', practice: { from, to: project.duration, rate: 1 }, from: 'editor' });
    } finally {
      // The performance holds its own copy; nothing unsaved may linger for the next one.
      forget(shell.engine, project.id);
      // It never got going, so there is nothing to come back from.
      if (this.node.classList.contains('on')) this.testing = null;
    }
  }

  // ---- drawing ----

  frame(now) {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.frame);
    // Playtest takes the screen without telling this one to hide.
    if (!this.node.classList.contains('on')) {
      if (this.shell.stage.mode === 'play') this.suspend();
      return;
    }
    if (!this.project || this.work.hidden || !this.width) return;
    this.deck.update();
    if (this.pieceSheet.open) this.tempo.frame();
    const time = this.deck.time();
    if (this.deck.playing) {
      // The playhead travels to a third of the way across, then the piece moves under it.
      const x = this.xOf(time);
      if (this.follow && (x > this.width * 0.3 || x < 0)) this.view.start = Math.max(-34 / this.view.pps, time - (this.width * 0.3) / this.view.pps);
      this.stale = true;
    }
    if (this.playing !== this.deck.playing) {
      this.playing = this.deck.playing;
      this.playButton.firstChild.textContent = this.playing ? 'pause' : 'play';
      this.stale = true;
    }
    if (this.checkAt && now >= this.checkAt && !this.gesture && !this.held.size) this.check();
    if (this.updateAll) this.update();
    if (time !== this.painted) this.stale = true;
    if (!this.stale) return;
    this.stale = false;
    this.painted = time;
    this.draw(time);
    this.drawOverview(time);
    const text = `${stamp(time)} of ${clockTime(this.project.duration)}`;
    if (this.clock.textContent !== text) this.clock.textContent = text;
  }

  // Canvas paints, made again only when the colours or the width change.
  inks() {
    const { meta } = this.project;
    const key = `${meta.palette}${this.shell.store.settings.colors}`;
    if (this.paint?.key === key) return this.paint;
    const g = this.canvas.getContext('2d');
    const wave = g.createLinearGradient(0, 0, this.width, 0);
    wave.addColorStop(0, meta.palette[0]);
    wave.addColorStop(1, meta.palette[1]);
    const gutter = g.createLinearGradient(0, 0, 38, 0);
    gutter.addColorStop(0, NIGHT);
    gutter.addColorStop(0.6, 'rgba(16, 25, 37, 0.8)');
    gutter.addColorStop(1, 'rgba(16, 25, 37, 0)');
    this.paint = { key, wave, gutter, lanes: LANE_COLORS[this.shell.store.settings.colors].colors };
    return this.paint;
  }

  draw(time) {
    const { width, height, view, lanesTop, laneHeight, project } = this;
    const g = this.canvas.getContext('2d');
    const paint = this.inks();
    const { beats, downbeat, phrases, duration } = project;
    const from = view.start;
    const to = from + width / view.pps;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    g.font = FONT;
    g.textBaseline = 'middle';

    const begin = Math.max(0, this.xOf(0));
    const end = Math.min(width, this.xOf(duration));
    for (let lane = 0; lane < 4; lane += 1) {
      g.fillStyle = lane % 2 ? 'rgba(184, 212, 245, 0.045)' : 'rgba(184, 212, 245, 0.075)';
      g.fillRect(begin, lanesTop + lane * laneHeight, end - begin, laneHeight - 1);
    }

    // Beats, the parts between them where there is room, and bar numbers.
    const beatWidth = (60 / project.bpm) * view.pps;
    const every = 2 ** Math.max(0, Math.ceil(Math.log2(46 / (beatWidth * 4))));
    const parts = this.division && beatWidth / this.division >= 9 ? this.division : 1;
    for (let i = Math.max(0, beatAt(beats, from)); i < beats.length && beats[i] <= to; i += 1) {
      const x = Math.round(this.xOf(beats[i]));
      const bar = inBar(i, downbeat) === 0;
      const number = Math.floor((i - downbeat) / 4) + 1;
      if (bar || beatWidth >= 7) {
        g.fillStyle = bar ? 'rgba(237, 243, 250, 0.3)' : 'rgba(237, 243, 250, 0.11)';
        g.fillRect(x, bar ? RULER - 6 : lanesTop, 1, bar ? height - RULER + 6 : height - lanesTop);
      }
      if (bar && number > 0 && (number - 1) % every === 0) {
        g.fillStyle = '#b9c5da';
        g.fillText(String(number), x + 5, RULER / 2 + 1);
      }
      if (parts > 1 && beats[i + 1] !== undefined) {
        g.fillStyle = 'rgba(237, 243, 250, 0.055)';
        const span = (beats[i + 1] - beats[i]) * view.pps;
        for (let k = 1; k < parts; k += 1) g.fillRect(Math.round(this.xOf(beats[i]) + (span * k) / parts), lanesTop, 1, height - lanesTop);
      }
    }

    g.fillStyle = paint.wave;
    g.globalAlpha = 0.6;
    const waveFrom = Math.max(0, from);
    const waveTo = Math.min(duration, to);
    if (waveTo > waveFrom) {
      drawWave(g, project.analysis.peaks, this.gain, waveFrom, waveTo, this.xOf(waveFrom), (waveTo - waveFrom) * view.pps,
        RULER + this.waveHeight / 2, this.waveHeight / 2 - 2);
    }
    g.globalAlpha = 1;

    // Every mark is drawn; names only where they have room.
    const named = Math.max(1, Math.ceil(64 / (beatWidth * 16)));
    for (let i = 0; i < phrases.length; i += 1) {
      const x = Math.round(this.xOf(phrases[i]));
      if (x < -80 || x > width) continue;
      g.fillStyle = 'rgba(200, 184, 239, 0.75)';
      g.fillRect(x, RULER - 2, 2, this.waveHeight + 4);
      if (i % named === 0) g.fillText(`part ${i + 1}`, x + 7, RULER + 10);
    }

    this.drawNotes(g, paint, time, from, to);

    if (this.gesture?.kind === 'box') {
      const b = this.gesture;
      const left = this.xOf(b.time);
      g.fillStyle = 'rgba(184, 212, 245, 0.12)';
      g.strokeStyle = 'rgba(184, 212, 245, 0.8)';
      g.lineWidth = 1;
      g.fillRect(left, b.y, b.toX - left, b.toY - b.y);
      g.strokeRect(left, b.y, b.toX - left, b.toY - b.y);
    }

    const head = this.xOf(time);
    if (head >= -2 && head <= width + 2) {
      g.fillStyle = '#edf3fa';
      g.fillRect(head - 0.75, 4, 1.5, height - 4);
      g.beginPath();
      g.arc(head, 6, 5, 0, Math.PI * 2);
      g.fill();
    }

    // The keys that write each lane.
    g.fillStyle = paint.gutter;
    g.fillRect(0, lanesTop, 38, height - lanesTop);
    g.textAlign = 'center';
    for (let lane = 0; lane < 4; lane += 1) {
      g.fillStyle = paint.lanes[lane];
      g.fillText(keyName(this.shell.store.settings.keys[lane]).slice(0, 3), 13, lanesTop + (lane + 0.5) * laneHeight);
    }
    g.textAlign = 'left';
  }

  drawNotes(g, paint, time, from, to) {
    const { view, lanesTop, laneHeight, selection, flagged } = this;
    const notes = this.project.notes();
    const width = this.noteWidth;
    const size = Math.min(laneHeight * 0.58, 36);
    const half = width / 2;
    const radius = Math.min(6, width / 2);
    const margin = 24 / view.pps;
    const start = firstFrom(notes, from - this.longestHold - margin);
    const stop = firstFrom(notes, to + margin);
    const middle = (lane) => lanesTop + (lane + 0.5) * laneHeight;
    const shape = (x, y, w, h) => (w < 5 ? g.rect(x, y, w, h) : g.roundRect(x, y, w, h, radius));

    // Holds first, then heads over them, a lane at a time so each colour is one fill.
    for (let lane = 0; lane < 4; lane += 1) {
      const y = middle(lane);
      g.fillStyle = paint.lanes[lane];
      g.globalAlpha = 0.45;
      g.beginPath();
      for (let i = start; i < stop; i += 1) {
        const n = notes[i];
        if (n.lane === lane && n.duration) shape(this.xOf(n.time), y - size * 0.3, n.duration * view.pps + half * 0.5, size * 0.6);
      }
      g.fill();
      g.globalAlpha = 1;
      g.beginPath();
      for (let i = start; i < stop; i += 1) {
        const n = notes[i];
        if (n.lane !== lane) continue;
        shape(this.xOf(n.time) - half, y - size / 2, width, size);
        if (n.duration) g.rect(this.xOf(n.time + n.duration) - 1.5, y - size * 0.3, 3, size * 0.6);
      }
      g.fill();
    }
    if (width >= 7) {
      g.fillStyle = 'rgba(255, 255, 255, 0.45)';
      for (let i = start; i < stop; i += 1) g.fillRect(this.xOf(notes[i].time) - half + 2, middle(notes[i].lane) - size / 2 + 1.5, width - 4, 1.5);
    }

    // Chords joined upright, glides joined in order.
    const trail = (this.trail ||= new Map());
    trail.clear();
    g.strokeStyle = 'rgba(237, 243, 250, 0.6)';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = start; i < stop; i += 1) {
      const n = notes[i];
      const x = this.xOf(n.time);
      const next = notes[i + 1];
      if (n.chord && next?.chord === n.chord) {
        g.moveTo(x, middle(n.lane));
        g.lineTo(this.xOf(next.time), middle(next.lane));
      }
      if (!n.glide) continue;
      const last = trail.get(n.glide);
      if (last) {
        g.moveTo(this.xOf(last.time), middle(last.lane));
        g.lineTo(x, middle(n.lane));
      }
      trail.set(n.glide, n);
    }
    g.stroke();

    if (selection.size) {
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = start; i < stop; i += 1) {
        const n = notes[i];
        if (!selection.has(n.id)) continue;
        shape(this.xOf(n.time) - half - 3, middle(n.lane) - size / 2 - 3, n.duration * view.pps + width + 6, size + 6);
      }
      g.stroke();
      // Handles to drag a hold from, while there are few enough to tell apart.
      if (selection.size <= 8) {
        g.fillStyle = '#fff';
        for (let i = start; i < stop; i += 1) {
          const n = notes[i];
          if (!selection.has(n.id)) continue;
          const x = n.duration ? this.xOf(n.time + n.duration) + half + 3 : this.xOf(n.time) + half + 9;
          g.beginPath();
          g.roundRect(x - 2.5, middle(n.lane) - 8, 5, 16, 2.5);
          g.fill();
        }
      }
    }

    if (flagged.size) {
      g.fillStyle = '#ffd0df';
      for (let i = start; i < stop; i += 1) {
        const n = notes[i];
        if (!flagged.has(n.id)) continue;
        const x = this.xOf(n.time);
        const y = middle(n.lane) - size / 2 - 5;
        g.beginPath();
        g.moveTo(x - 5, y - 6);
        g.lineTo(x + 5, y - 6);
        g.lineTo(x, y + 1);
        g.fill();
      }
    }

    // Each note rings as the music passes it.
    if (!this.deck.playing) return;
    g.strokeStyle = '#fff';
    for (let i = firstFrom(notes, time - 0.2); i < notes.length && notes[i].time <= time; i += 1) {
      const n = notes[i];
      const age = (time - n.time) / 0.2;
      g.globalAlpha = 1 - age;
      g.lineWidth = 2;
      g.beginPath();
      shape(this.xOf(n.time) - half - 2 - age * 6, middle(n.lane) - size / 2 - 2 - age * 6, width + 4 + age * 12, size + 4 + age * 12);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // The whole piece in a strip: its sound, its notes and where the view is.
  drawOverview(time) {
    const width = this.overWidth;
    const height = this.overHeight;
    if (!width || !height) return;
    const { project } = this;
    const { duration, analysis } = project;
    if (this.overStale) {
      this.overStale = false;
      this.cache ||= document.createElement('canvas');
      this.cache.width = this.over.width;
      this.cache.height = this.over.height;
      const c = this.cache.getContext('2d');
      c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      c.fillStyle = 'rgba(184, 212, 245, 0.3)';
      drawWave(c, analysis.peaks, this.gain, 0, duration, 0, width, height / 2, height / 2 - 2);
      const lanes = this.inks().lanes;
      for (const note of project.notes()) {
        c.fillStyle = lanes[note.lane];
        c.fillRect((note.time / duration) * width, 3 + (note.lane * (height - 6)) / 4, Math.max(1, (note.duration / duration) * width), (height - 6) / 4 - 1);
      }
    }
    const g = this.over.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.over.width, this.over.height);
    g.drawImage(this.cache, 0, 0);
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    const left = clamp((this.view.start / duration) * width, 0, width);
    const right = clamp(((this.view.start + this.width / this.view.pps) / duration) * width, 0, width);
    g.fillStyle = 'rgba(237, 243, 250, 0.12)';
    g.fillRect(left, 0, right - left, height);
    g.strokeStyle = 'rgba(237, 243, 250, 0.6)';
    g.lineWidth = 1;
    g.strokeRect(left + 0.5, 0.5, Math.max(2, right - left - 1), height - 1);
    g.fillStyle = '#edf3fa';
    g.fillRect((time / duration) * width - 1, 0, 2, height);
  }
}
