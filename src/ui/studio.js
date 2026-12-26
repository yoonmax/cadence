import { choice, h, slider, toggle } from './dom.js';
import { isUnlocked, unlockProgress } from '../data/progress.js';
import {
  ENVIRONMENTS, HITS, KEYS, LANES, NOTES, ORIGINAL_LOOK, PALETTES, TRAILS, cleanLook,
} from '../look/registry.js';
import '../styles/studio.css';

const BASE = import.meta.env?.BASE_URL ?? '/';
const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const ARROWS = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3 };
const COSMETIC = ['env', 'keys', 'notes', 'hits', 'lanes', 'trail'];

// What each way of looking is called, and which cosmetics it lists.
const KINDS = [
  ['place', 'place', [['env', 'place', ENVIRONMENTS]]],
  ['keys', 'keys', [['keys', 'key material', KEYS]]],
  ['notes', 'notes', [['notes', 'note style', NOTES]]],
  ['touch', 'touch', [['hits', 'what a touch leaves behind', HITS]]],
  ['lanes', 'lanes and trails', [['lanes', 'lanes', LANES], ['trail', 'hold trails', TRAILS]]],
  ['colour', 'colour', [['palette', 'colour', PALETTES]]],
];

// Two colours that stand for a place until its picture is there.
const SKIES = {
  original: ['#101925', '#3d4e7c'], reverie: ['#4d5090', '#d8a8c8'], nebula: ['#1f1a42', '#a873c0'], undercurrent: ['#0b3249', '#59b9bd'],
  aurora: ['#0d2735', '#74d8a0'], euphoria: ['#c77d58', '#f1d29c'], bloom: ['#46304e', '#eea3b8'], afterhours: ['#131f39', '#d98a58'],
  monochrome: ['#12151a', '#cfd4dc'], mercury: ['#343c49', '#c3ccda'], hyperspace: ['#10143a', '#76a0f8'], prism: ['#1a2234', '#bfaefb'],
  singularity: ['#0b0d18', '#8794cd'], 'event-horizon': ['#0a0a10', '#e89a54'],
};

const line = (d, extra = '') => `<path d="${d}" ${extra}/>`;
const circle = (x, y, r, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" ${extra}/>`;
const SOLID = 'fill="currentColor" stroke="none"';
const FAINT = 'opacity="0.45"';

// Small drawings of the styles that the stage shows full size beside them.
const GLYPHS = {
  notes: {
    rings: circle(28, 20, 11) + circle(28, 20, 4, SOLID),
    orbs: circle(28, 20, 12, 'fill="currentColor" fill-opacity="0.35"') + circle(24, 16, 3, SOLID),
    comets: line('M28 2v14', FAINT) + line('M24 8v8M32 8v8', 'opacity="0.25"') + circle(28, 24, 8, SOLID),
    diamonds: line('M28 6l13 14-13 14-13-14z') + line('M15 20h26', FAINT),
    crystals: line('M28 3l8 10v14l-8 10-8-10V13z') + line('M28 3v34M20 13l8 7 8-7', FAINT),
    capsules: '<rect x="12" y="13" width="32" height="14" rx="7" fill="currentColor" fill-opacity="0.4"/>',
    embers: circle(28, 20, 5, SOLID) + [[19, 16, 2], [36, 14, 1.6], [38, 26, 2.2], [22, 29, 1.4], [30, 8, 1.2], [15, 24, 1]].map(([x, y, r]) => circle(x, y, r, SOLID)).join(''),
    outlines: circle(28, 20, 13, 'stroke-width="0.8"') + circle(28, 20, 9, 'stroke-width="0.8"'),
  },
  hits: {
    light: circle(28, 22, 4, SOLID) + circle(28, 22, 10) + circle(28, 22, 16, FAINT),
    ripples: '<ellipse cx="28" cy="26" rx="8" ry="3"/><ellipse cx="28" cy="26" rx="17" ry="6"/><ellipse cx="28" cy="26" rx="25" ry="9" opacity="0.4"/>',
    rings: circle(28, 20, 6) + circle(28, 20, 12) + circle(28, 20, 18, FAINT),
    dust: [[28, 30], [22, 24], [34, 22], [17, 15], [40, 14], [27, 13], [31, 6], [20, 7], [45, 24], [11, 25], [37, 31], [13, 33]].map(([x, y], i) => circle(x, y, i % 3 ? 1.2 : 2, SOLID)).join(''),
    resonance: line('M4 20q6-13 12 0t12 0 12 0 12 0') + line('M4 20q6 13 12 0t12 0 12 0 12 0', FAINT),
    absorb: line('M28 32L12 10M28 32V4M28 32l16-22', FAINT) + circle(28, 31, 5, SOLID),
    gravity: circle(28, 20, 4, SOLID) + line('M6 8q22 16 44 0M6 32q22-16 44 0M12 3q10 17 0 34M44 3q-10 17 0 34', FAINT),
    deform: line('M4 26c10 0 13-12 24-12s14 12 24 12') + line('M4 33c12 0 14-6 24-6s12 6 24 6', FAINT),
    shatter: line('M28 20L14 6l4 12zM28 20l16-12-5 13zM28 20l-13 14 11-5zM28 20l12 15 2-10z'),
    comet: line('M28 30L10 9M28 30L30 4M28 30l19-15', FAINT) + circle(10, 9, 2.4, SOLID) + circle(30, 4, 2.4, SOLID) + circle(47, 15, 2.4, SOLID),
    chroma: circle(24, 20, 12, 'stroke="#ff6d7d"') + circle(28, 20, 12, 'stroke="#6dffaa"') + circle(32, 20, 12, 'stroke="#7d93ff"'),
  },
  lanes: {
    strings: line('M14 2v36M23 2v36M33 2v36M42 2v36', 'stroke-width="1"'),
    beams: line('M13 2v36M23 2v36M33 2v36M43 2v36', 'stroke-width="7" opacity="0.3"'),
    rails: line('M9 2v36M16 2v36M21 2v36M28 2v36M33 2v36M40 2v36M45 2v36M52 2v36', 'stroke-width="0.8"'),
    dots: line('M14 3v35M23 3v35M33 3v35M42 3v35', 'stroke-width="2.4" stroke-dasharray="0.1 7"'),
    bare: [14, 23, 33, 42].map((x) => circle(x, 32, 3.5, 'stroke-width="1"')).join(''),
  },
  trail: {
    ribbon: line('M22 34V9a6 6 0 0 1 12 0v25') + circle(28, 33, 7, SOLID),
    beam: line('M28 6v27', 'stroke-width="12" opacity="0.4"') + line('M22 6h12M22 6v27M34 6v27'),
    thread: line('M28 9v24', 'stroke-width="1.4"') + circle(28, 7, 4) + circle(28, 33, 6, SOLID),
    silk: line('M28 4c-10 9-10 20 0 29M28 4c10 9 10 20 0 29M28 4c-3 9 3 20 0 29', 'stroke-width="0.9"') + circle(28, 33, 5, SOLID),
  },
};

function glyph(kind, id) {
  const node = h('span.glyph', { 'aria-hidden': 'true' });
  node.innerHTML = `<svg viewBox="0 0 56 40" width="56" height="40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[kind][id] ?? ''}</svg>`;
  return node;
}

// What earns a locked item, in a sentence.
export function earnLine(progress) {
  const { kind, rank, need, have } = progress;
  const sofar = need > 1 ? ` ${have} of ${need} so far.` : '';
  if (kind === 'songs') return `finish ${need} different pieces to keep it.${sofar}`;
  if (kind === 'combo') return `reach a combo of ${need} to keep it. your best is ${have}.`;
  if (kind === 'full') return need > 1 ? `finish ${need} pieces without a miss to keep it.${sofar}` : 'finish a piece without a miss to keep it.';
  if (need > 1) return `earn rank ${rank} or better on ${need} charts to keep it.${sofar}`;
  return `earn rank ${rank} on any chart to keep it.`;
}

// Where the look is chosen. The stage itself is the preview: a small performance plays in a
// rectangle of it while the chosen place fills the screen behind.
// new Studio(shell, { onSettings }); shell.open('studio').
export class Studio {
  constructor(shell, { onSettings } = {}) {
    this.shell = shell;
    this.onSettings = onSettings;
    this.active = false;
    this.kind = 'place';
    this.page = 'list';          // 'list', 'tuning' or 'saved'
    this.thumbs = new Map();
    this.pointers = new Map();
    this.keys = new Map();
    this.build();
  }

  get store() {
    return this.shell.store;
  }

  build() {
    this.back = h('button.wordmark', { type: 'button', 'aria-label': 'Back', onclick: () => this.shell.back() }, 'cadence.');
    this.tabs = KINDS.map(([id, name]) => h('button.kind', {
      type: 'button', role: 'tab', id: `kind-${id}`, 'aria-controls': 'studio-side', onclick: (e) => this.pickKind(id, e.detail > 0),
    }, name === 'lanes and trails' ? ['lanes', h('span.long', ' and trails')] : name));
    this.tablist = h('div.studio-kinds', { role: 'tablist', 'aria-label': 'What to change' }, this.tabs);
    this.tablist.addEventListener('keydown', (e) => this.moveKind(e));
    this.side = h('div.studio-side', { id: 'studio-side', role: 'tabpanel' });

    this.field = h('div.studio-field', { 'aria-hidden': 'true' });
    this.field.addEventListener('pointerdown', (e) => this.pointerDown(e));
    for (const type of ['pointerup', 'pointercancel']) this.field.addEventListener(type, (e) => this.pointerUp(e));
    this.trying = h('p.studio-trying', { role: 'status' });

    this.surpriseButton = h('button.quiet', { type: 'button', onclick: () => this.surprise() }, 'surprise me');
    this.originalButton = h('button.quiet', { type: 'button', onclick: () => this.original() }, 'the original');
    this.savedButton = h('button.quiet', { type: 'button', 'aria-pressed': 'false', onclick: () => this.turn('saved') }, 'saved looks');
    this.tuningButton = h('button.quiet', { type: 'button', 'aria-pressed': 'false', onclick: () => this.turn('tuning') }, 'fine tuning');
    this.actions = h('div.studio-actions', this.surpriseButton, this.originalButton, this.savedButton, this.tuningButton);
    this.note = h('p.studio-note', 'nothing here changes scoring. for what does, see ',
      h('button.inline', { type: 'button', onclick: () => this.onSettings?.() }, 'settings'), '.');

    this.node = h('section.screen.studio', { 'aria-label': 'appearance' },
      this.back, h('h2.visually-hidden', 'appearance'), this.tablist, this.side, this.field, this.trying, this.actions, this.note);

    this.onResize = () => this.place(this.shell.stage);
    this.onKeyUp = (e) => this.keyUp(e);
    new MutationObserver(() => !this.node.classList.contains('on') && this.hide())
      .observe(this.node, { attributes: true, attributeFilter: ['class'] });
  }

  show({ kind } = {}) {
    if (kind) this.kind = kind;
    if (this.active) return;
    this.active = true;
    this.page = 'list';
    // The stage reads a copy while we are here, so what is only being tried is never saved.
    this.draft = { ...this.store.look };
    this.shell.stage.look = this.draft;
    this.render();
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keyup', this.onKeyUp);
  }

  hide() {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keyup', this.onKeyUp);
    clearTimeout(this.later);
    this.releaseAll();
    const { stage } = this.shell;
    const tried = this.draft.env !== this.store.look.env;
    stage.look = this.store.look;
    stage.preview(null);
    stage.setPalette(stage.songColors);
    if (tried) this.shell.dress();
  }

  place(stage) {
    if (!this.active) return;
    const { left: x, top: y, width: w, height } = this.field.getBoundingClientRect();
    stage.preview({ x, y, w, h: height });
    this.trying.style.left = `${x}px`;
    this.trying.style.width = `${w}px`;
  }

  // --- what is chosen ---

  locked(kind, id) {
    return COSMETIC.includes(kind) && !isUnlocked(this.store, kind, id);
  }

  // Shows a change at once, and keeps it if it is the player's to keep.
  apply(changes, keep = true) {
    Object.assign(this.draft, changes);
    if (keep) {
      Object.assign(this.store.look, changes);
      this.store.save();
    }
    this.dressUp(changes);
    this.paint();
  }

  dressUp(changes) {
    const { stage } = this.shell;
    if ('palette' in changes) stage.setPalette(stage.songColors);
    if ('env' in changes && !this.draft.adaptive && !this.draft.shuffle) stage.setEnvironment(this.draft.env);
  }

  choose(slot, id) {
    const locked = this.locked(slot, id);
    if (slot !== 'env') this.apply({ [slot]: id }, !locked);
    else {
      // Choosing a place means this one, for every piece.
      const changes = { env: id, adaptive: false, shuffle: false };
      clearTimeout(this.later);
      this.apply(changes, !locked);
    }
    this.shell.sound('tick', { level: 0.32 });
  }

  // 'one' keeps a single place, 'song' lets each piece bring its own, 'new' changes every time.
  get following() {
    return this.draft.shuffle ? 'new' : this.draft.adaptive ? 'song' : 'one';
  }

  follow(how) {
    const env = how === 'one' ? this.shell.stage.backdrop.wanted ?? this.store.look.env : this.store.look.env;
    const owned = this.locked('env', env) ? this.store.look.env : env;
    this.apply({ adaptive: how === 'song', shuffle: how === 'new', env: owned });
    if (how !== 'one') this.redress();
  }

  // Lets the app decide the place again, and reads its choice back once it has made it.
  redress() {
    this.shell.dress();
    clearTimeout(this.later);
    this.later = setTimeout(() => this.paint(), 480);
  }

  // Puts a whole look up at once: a saved one, a surprise or the original.
  wear(look) {
    const next = cleanLook(look);
    for (const kind of COSMETIC) if (this.locked(kind, next[kind])) next[kind] = this.store.look[kind];
    Object.assign(this.store.look, next);
    this.store.save();
    Object.assign(this.draft, next);
    const { stage } = this.shell;
    stage.setPalette(stage.songColors);
    if (next.adaptive || next.shuffle) this.redress();
    else stage.setEnvironment(next.env);
    this.paint();
  }

  original() {
    this.wear(ORIGINAL_LOOK);
    this.shell.sound('silk', { level: 0.4 });
    this.shell.say('The original look is back');
  }

  surprise() {
    const pick = (list) => list[Math.floor(Math.random() * list.length)].id;
    const from = (kind, list) => pick(list.filter((x) => x.id !== this.draft[kind] && !this.locked(kind, x.id)));
    this.wear({
      ...this.store.look, adaptive: false, shuffle: false, env: from('env', ENVIRONMENTS), keys: from('keys', KEYS), notes: from('notes', NOTES),
      hits: from('hits', HITS), lanes: from('lanes', LANES.filter((x) => x.id !== 'bare')), trail: from('trail', TRAILS), palette: pick(PALETTES),
    });
    this.shell.sound('rise', { level: 0.3 });
    this.shell.say(`Surprise: ${this.name('env', this.draft.env)}, ${this.name('keys', this.draft.keys)} keys, ${this.name('notes', this.draft.notes)}`);
  }

  name(kind, id) {
    const list = { env: ENVIRONMENTS, keys: KEYS, notes: NOTES, hits: HITS, lanes: LANES, trail: TRAILS }[kind];
    return list.find((x) => x.id === id)?.name ?? id;
  }

  // --- the panel ---

  pickKind(id, animate) {
    const changed = id !== this.kind || this.page !== 'list';
    this.kind = id;
    this.page = 'list';
    if (changed) {
      this.render(animate);
      this.shell.sound('tap', { level: 0.26 });
    }
  }

  moveKind(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = (KINDS.findIndex(([id]) => id === this.kind) + step + KINDS.length) % KINDS.length;
    this.pickKind(KINDS[next][0], false);
    this.tabs[next].focus();
  }

  turn(page) {
    this.page = this.page === page ? 'list' : page;
    this.render(false);
    this.shell.sound('tap', { level: 0.26 });
    if (this.page !== 'list') this.side.querySelector('button, input')?.focus({ focusVisible: false });
  }

  render(animate = false) {
    KINDS.forEach(([id], i) => {
      const on = id === this.kind && this.page === 'list';
      this.tabs[i].setAttribute('aria-selected', String(on));
      this.tabs[i].tabIndex = id === this.kind ? 0 : -1;
    });
    this.side.setAttribute('aria-labelledby', `kind-${this.kind}`);
    this.savedButton.setAttribute('aria-pressed', String(this.page === 'saved'));
    this.tuningButton.setAttribute('aria-pressed', String(this.page === 'tuning'));
    this.rows = [];
    this.pageSync = null;
    if (this.page === 'tuning') this.renderTuning();
    else if (this.page === 'saved') this.renderSaved();
    else this.renderList();
    this.side.scrollTop = 0;
    this.paint();
    this.side.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
    if (animate) this.enter();
  }

  // The names arrive one after another; only ever for a pointer.
  enter() {
    const still = this.shell.stage.reduced;
    [...this.side.querySelectorAll('.pick')].slice(0, 12).forEach((node, i) => node.animate(
      [{ opacity: 0, transform: still ? 'none' : 'translateX(-10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, delay: i * 22, easing: EASE, fill: 'backwards' },
    ));
  }

  renderList() {
    const [, , groups] = KINDS.find(([id]) => id === this.kind);
    const parts = [];
    if (this.kind === 'place') {
      this.followControl = choice('each piece gets', [['one', 'this one'], ['song', 'its own'], ['new', 'a new one']], {
        read: () => this.following, write: (v) => this.follow(v),
      });
      this.followControl.classList.add('follow');
      parts.push(this.followControl);
    }
    for (const [slot, label, items] of groups) {
      const rows = items.map((item) => this.row(slot, item));
      const group = h('div.picks', { role: 'radiogroup', 'aria-label': label }, rows.map((r) => r.node));
      group.addEventListener('keydown', (e) => this.movePick(e, rows));
      if (groups.length > 1) parts.push(h('h3', label));
      parts.push(group);
      this.rows.push(...rows);
    }
    if (this.kind === 'colour') {
      parts.push(h('p.side-note', 'lane colours tell the four keys apart, so they live in ',
        h('button.inline', { type: 'button', onclick: () => this.onSettings?.() }, 'settings'), '.'));
    }
    this.side.replaceChildren(...parts);
  }

  row(slot, item) {
    const says = h('span.pick-line');
    const picture = slot === 'env' ? this.thumb(item.id)
      : slot === 'keys' ? h('span.mat', { 'aria-hidden': 'true', 'data-mat': item.id }, h('i'))
        : slot === 'palette' ? this.swatch(item)
          : glyph(slot, item.id);
    const node = h('button.pick', {
      type: 'button', role: 'radio', onclick: () => this.choose(slot, item.id),
    }, picture, h('span.pick-text', h('span.pick-name', item.name), says));
    return { slot, item, node, says };
  }

  movePick(event, rows) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const at = rows.findIndex((r) => r.node === event.target);
    const next = rows[(at + step + rows.length) % rows.length];
    this.choose(next.slot, next.item.id);
    next.node.focus();
  }

  // A captured picture of the place if the release carries one, otherwise two of its colours.
  thumb(id) {
    const [a, b] = SKIES[id] ?? SKIES.original;
    const node = h('span.thumb', { 'aria-hidden': 'true', style: `--a:${a};--b:${b}` });
    let picture = this.thumbs.get(id);
    if (picture === undefined) {
      picture = new Image();
      picture.alt = '';
      picture.decoding = 'async';
      picture.onerror = () => {
        this.thumbs.set(id, null);
        picture.remove();
      };
      picture.src = `${BASE}env/${id}.jpg`;
      this.thumbs.set(id, picture);
    }
    if (picture) node.append(picture);
    return node;
  }

  swatch(palette) {
    const node = h('span.swatch', { 'aria-hidden': 'true' });
    const [a, b] = palette.colors ?? this.shell.stage.songColors ?? ['#B8D4F5', '#C8B8EF'];
    node.classList.toggle('from-song', !palette.colors);
    node.style.setProperty('--a', a);
    node.style.setProperty('--b', b);
    return node;
  }

  renderTuning() {
    const percent = (v) => `${Math.round(v * 100)}%`;
    const bar = (label, key, min, max, format = percent) => slider(label, {
      min, max, step: 0.05, value: this.draft[key], format, apply: (v) => this.apply({ [key]: v }),
    });
    const story = toggle('follows the story', {
      line: 'the place changes as the piece builds', read: () => this.draft.cinematic, write: (v) => this.apply({ cinematic: v }),
    });
    const controls = [
      ['intensity', bar('presence', 'intensity', 0, 1)],
      ['brightness', bar('brightness', 'brightness', 0.4, 1.4)],
      ['motion', bar('motion', 'motion', 0, 1.6)],
      ['react', bar('reaction to music', 'react', 0, 1)],
      ['density', bar('particles', 'density', 0, 1.5)],
    ];
    this.pageSync = () => {
      for (const [key, control] of controls) control.set(this.draft[key]);
      story.sync();
    };
    this.side.replaceChildren(h('h3', 'fine tuning'), h('div.group.tuning', controls.map(([, control]) => control), story),
      h('p.side-note', this.shell.stage.reduced ? 'reduced effects is on, so movement stays gentle.' : 'the music only moves the picture during a performance.'));
  }

  renderSaved() {
    const { presets } = this.store;
    const taken = (name) => presets.some((p) => p.name === name);
    let n = 1;
    while (taken(n === 1 ? 'my look' : `my look ${n}`)) n += 1;
    const field = h('input.name', { type: 'text', maxLength: 32, 'aria-label': 'Name for this look', placeholder: n === 1 ? 'my look' : `my look ${n}`, autocomplete: 'off' });
    const save = () => {
      const name = field.value.trim() || field.placeholder;
      const look = { ...this.store.look };
      const same = presets.findIndex((p) => p.name === name);
      if (same >= 0) presets[same] = { name, look };
      else presets.push({ name, look });
      this.store.save();
      this.shell.sound('place', { level: 0.4 });
      this.shell.say(`Saved as ${name}`);
      this.render();
      // The list is built afresh, so the hand is put back where it was.
      this.side.querySelector('.save-look button')?.focus({ focusVisible: false });
    };
    const form = h('form.save-look', { onsubmit: (e) => { e.preventDefault(); save(); } }, field, h('button.quiet', { type: 'submit' }, 'save this look'));
    const list = h('ul.saved', presets.map((preset, i) => this.presetRow(preset, i)));
    this.side.replaceChildren(h('h3', 'saved looks'), form, presets.length ? list : h('p.side-note', 'nothing saved yet. a saved look keeps the place, keys, notes and everything else chosen here.'));
  }

  presetRow(preset, i) {
    const { presets } = this.store;
    const item = h('li');
    const apply = h('button.pick.preset', {
      type: 'button', onclick: () => {
        this.wear(preset.look);
        this.shell.sound('silk', { level: 0.35 });
        this.shell.say(`${preset.name} applied`);
      },
    }, this.thumb(preset.look.env), h('span.pick-text', h('span.pick-name', preset.name),
      h('span.pick-line', `${this.name('keys', preset.look.keys)}, ${this.name('notes', preset.look.notes)}`)));
    const rename = h('button.quiet', {
      type: 'button', 'aria-label': `Rename ${preset.name}`, onclick: () => {
        const field = h('input.name', { type: 'text', maxLength: 32, value: preset.name, 'aria-label': 'New name' });
        const done = (keep) => {
          if (!field.isConnected) return;
          const name = field.value.trim();
          if (keep && name) {
            preset.name = name;
            this.store.save();
          }
          this.render();
          this.side.querySelectorAll('.saved li')[i]?.querySelector('button')?.focus({ focusVisible: false });
        };
        this.cancelRename = () => done(false);
        const form = h('form.save-look', { onsubmit: (e) => { e.preventDefault(); done(true); } }, field, h('button.quiet', { type: 'submit' }, 'done'));
        item.replaceChildren(form);
        field.focus();
        field.select();
      },
    }, 'rename');
    const remove = h('button.quiet', {
      type: 'button', 'aria-label': `Remove ${preset.name}`, onclick: () => {
        // Asked twice, in place: a saved look cannot be brought back.
        if (remove.textContent === 'remove') {
          remove.textContent = 'remove it?';
          remove.setAttribute('aria-label', `Remove ${preset.name} for good`);
          return;
        }
        presets.splice(i, 1);
        this.store.save();
        this.shell.say(`${preset.name} removed`);
        this.render();
        const left = this.side.querySelectorAll('.saved li');
        (left[Math.min(i, left.length - 1)] ?? this.side).querySelector('button')?.focus({ focusVisible: false });
      },
      onblur: () => {
        remove.textContent = 'remove';
      },
    }, 'remove');
    item.append(apply, h('div.preset-ways', rename, remove));
    return item;
  }

  // Marks what is chosen, says what is only being tried, and brings the controls in line.
  paint() {
    const tried = [];
    for (const slot of COSMETIC) {
      const id = this.draft[slot];
      if (slot === 'env' && this.following !== 'one') continue;
      if (this.locked(slot, id)) tried.push([slot, id]);
    }
    const [first] = tried;
    this.trying.textContent = first ? `trying ${this.name(...first)}. ${earnLine(unlockProgress(this.store, ...first))}` : '';
    const following = this.following;
    const shown = following === 'one' ? this.draft.env : this.shell.stage.backdrop.wanted;
    for (const { slot, item, node, says } of this.rows ?? []) {
      const on = (slot === 'env' ? shown : this.draft[slot]) === item.id;
      node.setAttribute('aria-checked', String(on));
      node.tabIndex = -1;
      const locked = this.locked(slot, item.id);
      node.classList.toggle('locked', locked);
      let text = locked ? earnLine(unlockProgress(this.store, slot, item.id)) : on ? item.line ?? '' : '';
      if (slot === 'env' && on && following === 'song') text = 'what this piece brings with it';
      if (slot === 'env' && on && following === 'new') text = 'drawn for this piece';
      says.textContent = text;
    }
    // One stop per group for the tab key.
    for (const group of this.side.querySelectorAll('.picks')) {
      const on = group.querySelector('[aria-checked="true"]') ?? group.firstElementChild;
      if (on) on.tabIndex = 0;
    }
    if (this.kind === 'place' && this.page === 'list') this.followControl?.sync();
    this.pageSync?.();
    for (const node of this.side.querySelectorAll('.swatch.from-song')) {
      const colors = this.shell.stage.songColors;
      if (!colors) continue;
      node.style.setProperty('--a', colors[0]);
      node.style.setProperty('--b', colors[1]);
    }
  }

  // --- playing the preview ---

  press(lane) {
    const { stage } = this.shell;
    stage.pressKey(lane, 0.6);
    // What a carried hold shows is the chosen way a touch is answered, on this lane.
    stage.judged({ type: 'holdEnd', clean: true, index: -1, note: { lane } });
    this.shell.sound(`contact${lane}`, { level: 0.4 });
  }

  lift(lane) {
    if (![...this.keys.values(), ...this.pointers.values()].includes(lane)) this.shell.stage.releaseKey(lane);
  }

  releaseAll() {
    const lanes = [...this.keys.values(), ...this.pointers.values()];
    this.keys.clear();
    this.pointers.clear();
    for (const lane of lanes) this.shell.stage.releaseKey(lane);
  }

  pointerDown(event) {
    const { keys, board } = this.shell.stage;
    let lane = 0;
    for (let i = 1; i < 4; i += 1) if (Math.abs(keys[i].x.value - event.clientX) < Math.abs(keys[lane].x.value - event.clientX)) lane = i;
    if (Math.abs(keys[lane].x.value - event.clientX) > board.pitch * 0.75) return;
    event.preventDefault();
    this.field.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, lane);
    this.press(lane);
  }

  pointerUp(event) {
    const lane = this.pointers.get(event.pointerId);
    if (lane === undefined) return;
    this.pointers.delete(event.pointerId);
    this.lift(lane);
  }

  keyDown(event) {
    if (!this.active) return false;
    const typing = event.target.matches?.('input[type="text"]');
    if (event.code === 'Escape') {
      if (typing && event.target.closest('.saved li')) this.cancelRename();
      else if (this.page !== 'list') this.turn(this.page);
      else return false;
      event.preventDefault();
      return true;
    }
    if (typing || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return false;
    // A lane bound to space must not stop space from pressing a focused button.
    if (event.code === 'Space' && event.target.matches?.('button')) return false;
    const own = this.store.settings.keys.indexOf(event.code);
    const lane = own >= 0 ? own : ARROWS[event.code] ?? -1;
    if (lane < 0) return false;
    event.preventDefault();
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
}
