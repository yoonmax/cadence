import { FARTHEST } from '../store.js';
import { LANE_COLORS } from '../look/registry.js';
import { download as saveFile } from '../share.js';
import { choice, dialog, h, keyName, slider, toggle } from './dom.js';
import '../styles/settings.css';

const SECTIONS = [['play', 'play'], ['sound', 'sound'], ['picture', 'picture'], ['comfort', 'comfort'], ['save', 'your save']];
const ON_SCREEN = [['combo', 'combo'], ['words', 'verdict words'], ['sections', 'section marks'], ['score', 'live score'], ['best', 'against your best'], ['time', 'time left']];

const percent = (v) => `${Math.round(v * 100)}%`;
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// Everything about how the game plays, sounds and behaves. How it looks is the studio's.
// new Settings({ store, engine, onChange, onCalibrate, onLesson, onStudio })
export class Settings {
  constructor({ store, engine, onChange, onCalibrate, onLesson = null, onStudio = null, download = saveFile }) {
    Object.assign(this, { store, engine, onChange, onCalibrate, onLesson, onStudio, download });
    this.controls = [];
    this.build();
  }

  build() {
    const { store, engine } = this;
    // The store may swap its settings object after a restore, so always ask for the current one.
    const s = () => store.settings;
    const keep = (control, read) => {
      this.controls.push(() => (read ? control.set(read()) : control.sync()));
      return control;
    };
    const range = (label, name, options) => keep(slider(label, { ...options, value: s()[name] }), () => s()[name]);
    const volume = (name, label, sample) => {
      const control = range(label, name, {
        min: 0, max: 1, step: 0.01, format: percent, apply: (v) => {
          engine.setLevel(name, v);
          this.saved();
        },
      });
      // A sound at the new level once the hand lets go.
      if (sample) control.querySelector('input').addEventListener('change', () => engine.effect(sample, { level: 0.5 }));
      return control;
    };
    const flag = (label, name, line, target = s) => keep(toggle(label, {
      line, read: () => target()[name], write: (v) => {
        target()[name] = v;
        this.saved();
      },
    }));

    this.offset = slider('timing', {
      min: -FARTHEST, max: FARTHEST, step: 1, value: s().offset, format: (v) => `${v > 0 ? '+' : ''}${v} ms`, apply: (v) => {
        if (v !== s().offset) store.setOffset(v);
        this.saved();
      },
    });
    this.keyButtons = s().keys.map((code, i) => h('button.keycap', { type: 'button', onclick: () => this.listen(i) }, keyName(code)));
    this.hint = h('p.hint', { role: 'status' });
    const coarse = matchMedia('(pointer: coarse)').matches;

    const play = [
      this.offset,
      h('button.quiet.wide', { type: 'button', onclick: () => this.onCalibrate() }, 'set timing by ear'),
      range('note speed', 'speed', {
        min: 0.7, max: 1.5, step: 0.05, format: (v) => `${v.toFixed(2)}×`, apply: (v) => {
          s().speed = v;
          this.saved();
        },
      }),
      h('div.keys-group', h('div.row', h('span', 'keys'), h('div.keycaps', this.keyButtons)), this.hint),
      flag('metronome', 'metronome', 'a click on the beat while practising'),
      this.onLesson && h('button.quiet.start', { type: 'button', onclick: () => this.leave(this.onLesson) }, 'play the first lesson'),
    ];

    const sound = [
      volume('music', 'accompaniment'), volume('notes', 'your notes'), volume('effects', 'interface', 'tap'), volume('feedback', 'feedback', 'spark'),
      h('p.set-note', 'feedback is the small sound that answers a perfect touch or a long run.'),
    ];

    const quality = keep(choice('graphics', ['auto', 'high', 'balanced', 'low'], {
      read: () => s().quality, write: (v) => {
        s().quality = v;
        this.saved();
      },
    }));
    const hud = () => s().hud;
    const picture = [
      quality,
      range('background dim', 'dim', {
        min: 0, max: 0.7, step: 0.05, format: percent, apply: (v) => {
          s().dim = v;
          this.saved();
        },
      }),
      flag('still picture', 'still', 'the background holds still. notes and keys keep moving.'),
      h('h4', 'on screen while playing'),
      h('div.on-screen', ON_SCREEN.map(([name, label]) => flag(label, name, '', hud))),
      this.onStudio && h('button.quiet.start', { type: 'button', onclick: () => this.leave(this.onStudio) }, 'choose how cadence. looks'),
    ];

    const reduced = () => s().reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion = keep(choice('effects', ['full', 'reduced'], {
      read: () => (reduced() ? 'reduced' : 'full'), write: (v) => {
        s().reduced = v === 'reduced';
        this.saved();
      },
    }));
    const comfort = [
      motion,
      h('p.set-note', 'reduced slows the background to a drift and removes pulses, ripples and shake.'),
      'vibrate' in navigator && coarse && flag('haptics', 'haptics', 'a small tick under your finger'),
      this.colours(),
    ];

    this.status = h('p.set-status', { role: 'status' });
    this.file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => this.bring() });
    this.confirm = h('div.confirm', { hidden: true });
    const save = [
      h('p.set-note', 'scores, progress, settings and appearance fit in one small file. recorded replays and music you added stay on this device and are not in it.'),
      h('div.set-ways',
        h('button.quiet', { type: 'button', onclick: () => this.export() }, 'save a copy'),
        h('button.quiet', { type: 'button', onclick: () => this.file.click() }, 'bring a copy in')),
      this.file,
      h('div.set-ways',
        h('button.quiet', { type: 'button', onclick: () => this.askForget(false) }, 'forget scores and progress'),
        h('button.quiet', { type: 'button', onclick: () => this.askForget(true) }, 'forget everything')),
      this.confirm,
      this.status,
    ];

    const parts = { play, sound, picture, comfort, save };
    this.sections = SECTIONS.map(([id, name]) => h('section.set-part', { 'aria-labelledby': `set-${id}` },
      h('h3', { id: `set-${id}`, tabIndex: -1 }, name), h('div.group', parts[id].filter(Boolean))));
    this.rail = h('nav.set-rail', { 'aria-label': 'Sections' },
      SECTIONS.map(([, name], i) => h('button.set-jump', { type: 'button', onclick: () => this.jump(i) }, name)));
    this.node = dialog('settings',
      h('header', h('h2', 'settings'), h('button.quiet', { type: 'button', onclick: () => this.node.close() }, 'done')),
      this.rail, ...this.sections);
    this.node.addEventListener('close', () => this.stopListening());
    this.node.addEventListener('scroll', () => this.follow(), { passive: true });
  }

  // Four ways to colour the lanes, each shown as the four lanes themselves.
  colours() {
    const ids = Object.keys(LANE_COLORS);
    const buttons = ids.map((id) => h('button.hue', { type: 'button', role: 'radio', onclick: () => pick(id) },
      h('span.lanes', { 'aria-hidden': 'true' }, LANE_COLORS[id].colors.map((color) => h('i', { style: `--c:${color}` }))),
      h('span', LANE_COLORS[id].name)));
    const paint = () => buttons.forEach((b, i) => {
      const on = ids[i] === this.store.settings.colors;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    const pick = (id) => {
      this.store.settings.colors = id;
      paint();
      this.saved();
    };
    const group = h('div.hues', { role: 'radiogroup', 'aria-label': 'lane colours' }, buttons);
    group.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = (buttons.indexOf(e.target) + step + buttons.length) % buttons.length;
      pick(ids[next]);
      buttons[next].focus();
    });
    paint();
    this.controls.push(paint);
    return h('div.hue-row', h('h4', 'lane colours'), group);
  }

  open() {
    this.syncOffset();
    for (const sync of this.controls) sync();
    this.keyButtons.forEach((b, i) => { b.textContent = keyName(this.store.settings.keys[i]); });
    this.hint.textContent = '';
    this.status.textContent = '';
    this.confirm.hidden = true;
    this.node.showModal();
    this.node.scrollTop = 0;
    this.follow();
  }

  jump(i) {
    const still = this.store.settings.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    const heading = this.sections[i].querySelector('h3');
    heading.focus({ preventScroll: true, focusVisible: false });
    this.sections[i].scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }

  // Marks in the rail which part is under the reader's eye.
  follow() {
    if (this.following) return;
    this.following = requestAnimationFrame(() => {
      this.following = 0;
      const { node } = this;
      // A rail that stands beside the text covers none of it; one that lies above does.
      const rail = this.rail.getBoundingClientRect();
      const beside = this.sections[0].getBoundingClientRect().left >= rail.right;
      const line = (beside ? rail.top : rail.bottom) + 80;
      const end = node.scrollTop + node.clientHeight >= node.scrollHeight - 4;
      let at = 0;
      this.sections.forEach((section, i) => { if (section.getBoundingClientRect().top < line) at = i; });
      if (end) at = this.sections.length - 1;
      [...this.rail.children].forEach((button, i) => button.setAttribute('aria-current', String(i === at)));
    });
  }

  leave(then) {
    this.node.close();
    then();
  }

  syncOffset() {
    this.offset.set(this.store.settings.offset);
  }

  saved() {
    this.store.save();
    this.onChange();
  }

  export() {
    const day = new Date().toISOString().slice(0, 10);
    this.download(new Blob([this.store.backup()], { type: 'application/json' }), `cadence-save-${day}.json`);
    this.status.textContent = 'a copy of your save is in your downloads.';
  }

  async bring() {
    const [file] = this.file.files;
    this.file.value = '';
    if (!file) return;
    this.confirm.hidden = true;
    this.status.textContent = '';
    let text = '';
    let given = null;
    try {
      text = await file.text();
      given = JSON.parse(text);
    } catch {
      given = null;
    }
    if (given?.cadence !== 'save') {
      this.status.textContent = 'this file is not a cadence save.';
      return;
    }
    const made = new Date(given.at);
    const when = Number.isNaN(made.getTime()) ? '' : ` from ${made.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase()}`;
    this.ask(`this replaces the scores, progress, settings and appearance here with the copy${when}. replays and music on this device stay.`, 'replace them', () => {
      this.store.restore(text);
      location.reload();
    });
  }

  askForget(all) {
    const { store } = this;
    const scores = [store.best, ...Object.values(store.ranks)].reduce((n, table) => n + Object.values(table).reduce((m, levels) => m + Object.keys(levels).length, 0), 0);
    const lost = [
      many(scores, 'best score'), 'marathon and endless records', 'achievements and unlocked looks',
      many(store.favorites.length, 'favourite'), many(store.playlists.length, 'playlist'),
    ];
    if (all) lost.push(many(store.presets.length, 'saved look'), 'your keys, timing, settings and appearance');
    const line = `this removes ${lost.slice(0, -1).join(', ')} and ${lost.at(-1)}. ${all ? '' : 'settings and appearance stay. '}replays and music you added stay on this device. it cannot be undone.`;
    this.ask(line, all ? 'forget everything' : 'forget them', () => {
      store.forget(all);
      location.reload();
    });
  }

  // Nothing is lost on one press: the consequence is named first, and the safe answer has focus.
  ask(line, yes, act) {
    const no = h('button.quiet', { type: 'button', onclick: () => { this.confirm.hidden = true; } }, 'keep things as they are');
    const go = h('button.quiet.grave', {
      type: 'button', onclick: () => {
        try {
          act();
        } catch (error) {
          this.confirm.hidden = true;
          this.status.textContent = `${error.message}.`;
        }
      },
    }, `yes, ${yes}`);
    this.confirm.replaceChildren(h('p', line), h('div.set-ways', no, go));
    this.confirm.hidden = false;
    no.focus();
    this.confirm.scrollIntoView({ block: 'nearest' });
  }

  listen(index) {
    this.stopListening();
    this.keyButtons[index].classList.add('listening');
    this.hint.textContent = 'press a new key';
    this.heard = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code !== 'Escape') {
        const { keys } = this.store.settings;
        const taken = keys.indexOf(event.code);
        // Swapping keeps all four keys distinct.
        if (taken >= 0) keys[taken] = keys[index];
        keys[index] = event.code;
        this.keyButtons.forEach((b, i) => { b.textContent = keyName(keys[i]); });
        this.saved();
      }
      this.stopListening();
    };
    window.addEventListener('keydown', this.heard, { capture: true, once: true });
  }

  stopListening() {
    if (this.heard) window.removeEventListener('keydown', this.heard, { capture: true });
    this.heard = null;
    this.keyButtons.forEach((b) => b.classList.remove('listening'));
    this.hint.textContent = '';
  }
}
