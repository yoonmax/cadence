import { FARTHEST } from '../store.js';
import { dialog, h, keyName } from './dom.js';

export class Settings {
  constructor({ store, engine, onChange, onCalibrate }) {
    this.store = store;
    this.engine = engine;
    this.onChange = onChange;
    const s = store.settings;
    const volume = (name, label) => this.slider(label, 0, 1, 0.01, s[name], (v) => `${Math.round(v * 100)}%`, (v) => {
      engine.setLevel(name, v);
      this.saved();
    });
    this.offset = this.slider('timing', -FARTHEST, FARTHEST, 1, s.offset, (v) => `${v > 0 ? '+' : ''}${v} ms`, (v) => {
      if (v !== s.offset) store.setOffset(v);
      this.saved();
    });
    this.keyButtons = s.keys.map((code, i) => h('button.keycap', { type: 'button', onclick: () => this.listen(i) }, keyName(code)));
    this.quality = this.choice('graphics', ['auto', 'high', 'balanced', 'low'], () => s.quality, (v) => { s.quality = v; });
    this.motion = this.choice('effects', ['full', 'reduced'], () => ((s.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'reduced' : 'full'), (v) => { s.reduced = v === 'reduced'; });
    this.hint = h('p.hint', { role: 'status' });
    this.node = dialog('settings',
      h('header', h('h2', 'settings'), h('button.quiet', { type: 'button', onclick: () => this.node.close() }, 'done')),
      h('div.group', volume('music', 'accompaniment'), volume('notes', 'your notes'), volume('effects', 'interface')),
      h('div.group', this.offset,
        h('button.quiet.wide', { type: 'button', onclick: onCalibrate }, 'set timing by ear'),
        this.slider('note speed', 0.7, 1.5, 0.05, s.speed, (v) => `${v.toFixed(2)}×`, (v) => {
          s.speed = v;
          this.saved();
        })),
      h('div.group.keys-group', h('div.row', h('span', 'keys'), h('div.keycaps', this.keyButtons)), this.hint),
      h('div.group', this.quality, this.motion));
    this.node.addEventListener('close', () => this.stopListening());
  }

  open() {
    this.syncOffset();
    this.hint.textContent = '';
    this.node.showModal();
  }

  syncOffset() {
    const input = this.offset.querySelector('input');
    input.value = this.store.settings.offset;
    input.dispatchEvent(new Event('input'));
  }

  saved() {
    this.store.save();
    this.onChange();
  }

  slider(label, min, max, step, value, format, apply) {
    const output = h('output', format(value));
    const input = h('input', { type: 'range', min, max, step, 'aria-label': label });
    input.value = value;
    const paint = () => input.style.setProperty('--at', `${((input.value - min) / (max - min)) * 100}%`);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      output.textContent = format(v);
      paint();
      apply(v);
    });
    paint();
    return h('label.row', h('span', label), input, output);
  }

  choice(label, options, read, write) {
    const buttons = options.map((option) => h('button.option', {
      type: 'button', role: 'radio', onclick: () => {
        write(option);
        paint();
        this.saved();
      },
    }, option));
    const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-checked', String(options[i] === read())));
    paint();
    return h('div.row', h('span', label), h('div.options', { role: 'radiogroup', 'aria-label': label }, buttons));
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

