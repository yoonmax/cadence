import { dialog, h, slider, toggle } from './dom.js';
import '../styles/hud.css';

const HOLD = 400;    // milliseconds, the same as holding R during play
const ON_SCREEN = [['combo', 'combo'], ['words', 'verdict words'], ['sections', 'section marks'], ['score', 'live score'], ['best', 'against your best'], ['time', 'time left']];
const percent = (v) => `${Math.round(v * 100)}%`;

// The pause sheet. The director opens it where it opened the old one:
// new Pause(shell, { onResume, onRestart, onLeave, onHud, practice }); open({ current, session }).
export class Pause {
  constructor(shell, { onResume, onRestart, onLeave, onHud, practice = null }) {
    Object.assign(this, { shell, onResume, onRestart, onLeave, onHud, practice });
    this.build();
  }

  build() {
    const { store, engine } = this.shell;
    const s = () => store.settings;
    const volume = (name, label) => slider(label, {
      min: 0, max: 1, step: 0.01, value: s()[name], format: percent, apply: (v) => {
        engine.setLevel(name, v);
        store.save();
      },
    });
    this.controls = {
      speed: slider('note speed', { min: 0.7, max: 1.5, step: 0.05, value: s().speed, format: (v) => `${v.toFixed(2)}×`, apply: (v) => this.setSpeed(v) }),
      dim: slider('background dim', {
        min: 0, max: 0.7, step: 0.05, value: s().dim, format: percent, apply: (v) => {
          s().dim = v;
          store.save();
        },
      }),
      music: volume('music', 'accompaniment'),
      notes: volume('notes', 'your notes'),
      effects: volume('effects', 'interface'),
      feedback: volume('feedback', 'feedback'),
    };
    this.switches = ON_SCREEN.map(([name, label]) => toggle(label, {
      read: () => s().hud[name], write: (v) => {
        s().hud[name] = v;
        store.save();
        this.onHud?.();
      },
    }));
    this.adjust = h('div.paused-adjust', { id: 'paused-adjust', hidden: true },
      h('div.group', this.controls.speed, this.controls.dim),
      h('div.group', this.controls.music, this.controls.notes, this.controls.effects, this.controls.feedback),
      h('div.group.on-screen', { role: 'group', 'aria-label': 'on screen' }, this.switches));

    this.of = h('p.paused-of');
    this.resume = h('button.pill.primary', { type: 'button', onclick: () => this.onResume() }, h('span.pill-label', 'resume'));
    this.fill = h('i', { 'aria-hidden': 'true' });
    this.hint = h('small', 'or hold R');
    this.again = h('button.quiet.again', { type: 'button', onclick: () => this.onRestart() }, this.fill, h('span', 'start over'), this.hint);
    this.part = h('button.quiet', { type: 'button', onclick: () => this.practise() });
    this.more = h('button.quiet', {
      type: 'button', 'aria-expanded': 'false', 'aria-controls': 'paused-adjust', onclick: () => this.showAdjust(this.adjust.hidden),
    }, 'adjust');
    this.leave = h('button.quiet', { type: 'button', onclick: () => this.onLeave() });
    this.node = dialog('paused', h('h2', 'paused'), this.of, this.resume, h('div.paused-ways', this.again, this.part, this.more, this.leave), this.adjust);
    this.node.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.onResume();
    });
    // A stray touch beside the buttons must not let the music run.
    this.node.addEventListener('pointerdown', (e) => e.target === this.node && e.stopImmediatePropagation(), true);
    this.node.addEventListener('keydown', (e) => this.holdDown(e));
    this.node.addEventListener('keyup', (e) => e.code === 'KeyR' && this.holdUp());
    this.node.addEventListener('close', () => this.holdUp());
  }

  get isOpen() {
    return this.node.open;
  }

  open({ current, session }) {
    this.current = current;
    this.session = session;
    const { info, level, how, data } = current;
    this.of.textContent = `${data.title}, ${level}`;
    const practising = how.mode === 'practice';
    const run = how.run;
    this.part.textContent = practising ? 'change the section' : 'practise this part';
    this.part.hidden = !this.practice || Boolean(run || how.replay || how.duel) || !info;
    this.leave.textContent = run?.pieces.length ? 'end the run' : how.replay ? 'back to results' : 'choose another';
    this.hint.hidden = this.shell.store.settings.keys.includes('KeyR') || matchMedia('(pointer: coarse)').matches;
    this.showAdjust(false);
    this.sync();
    if (!this.node.open) this.node.showModal();
    this.node.scrollTop = 0;
    this.resume.focus({ focusVisible: false });
  }

  close() {
    this.node.close();
  }

  sync() {
    const s = this.shell.store.settings;
    for (const [name, control] of Object.entries(this.controls)) control.set(s[name]);
    for (const control of this.switches) control.sync();
  }

  showAdjust(show) {
    this.adjust.hidden = !show;
    this.more.setAttribute('aria-expanded', String(show));
    this.node.classList.toggle('adjusting', show);
  }

  // Note speed reaches the notes already on their way, so the change can be seen behind the sheet.
  setSpeed(speed) {
    const { store, stage } = this.shell;
    const was = store.settings.speed;
    store.settings.speed = speed;
    if (stage.approach) stage.approach *= was / speed;
    store.save();
  }

  practise() {
    const { info, level, data, how } = this.current;
    const { transport } = this.session;
    this.practice.open({
      entry: info, level, data, practice: how.practice ?? null, time: transport.held ?? 0,
    });
  }

  holdDown(event) {
    if (event.code !== 'KeyR' || event.repeat || event.metaKey || event.ctrlKey || this.shell.store.settings.keys.includes('KeyR')) return;
    if (event.target.matches('input[type="text"]')) return;
    this.holdUp();
    this.node.classList.add('restarting');
    this.holding = setTimeout(() => {
      this.holdUp();
      this.onRestart();
    }, HOLD);
  }

  holdUp() {
    clearTimeout(this.holding);
    this.node.classList.remove('restarting');
  }
}
