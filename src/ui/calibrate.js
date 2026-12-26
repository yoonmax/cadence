import { dialog, h } from './dom.js';
import '../styles/settings.css';

const BEAT = 0.65;
const KEEP = 16;
const NEEDED = 8;

// Listen, watch, tap along. The middle of the player's taps becomes their timing offset.
export class Calibrate {
  constructor({ engine, store, onSaved }) {
    Object.assign(this, { engine, store, onSaved });
    this.dot = h('i.cal-dot');
    this.ring = h('i.cal-ring');
    this.pad = h('button.cal-pad', { type: 'button', 'aria-label': 'Tap on every beat' }, this.ring, this.dot);
    this.ticks = Array.from({ length: NEEDED }, () => h('i'));
    this.text = h('p.cal-text', { role: 'status' });
    this.now = h('p.cal-now');
    this.apply = h('button.pill.primary', { type: 'button', disabled: true, onclick: () => this.save() }, h('span.pill-label', 'use this timing'));
    this.node = dialog('calibrate',
      h('header', h('h2', 'timing'), h('button.quiet', { type: 'button', onclick: () => this.node.close() }, 'cancel')),
      h('p.lead', 'close your eyes if it helps. tap here, or press space, on every beat you hear.'),
      this.pad, h('div.cal-ticks', { 'aria-hidden': 'true' }, this.ticks), this.text, this.apply, this.now);
    this.pad.addEventListener('pointerdown', (e) => this.tap(e));
    this.node.addEventListener('keydown', (e) => {
      if (e.repeat || (e.code !== 'Space' && !store.settings.keys.includes(e.code))) return;
      if (e.target === this.apply && e.code === 'Space') return;
      e.preventDefault();
      this.tap(e);
    });
    this.node.addEventListener('close', () => this.stop());
  }

  async open() {
    await this.engine.wake();
    await this.engine.shared;
    this.taps = [];
    this.estimate = null;
    this.shift = this.store.settings.offset;
    this.origin = this.engine.ctx.currentTime + 0.4;
    this.scheduled = 0;
    this.apply.disabled = true;
    this.text.textContent = 'listening';
    const set = this.store.settings.offset;
    this.now.textContent = `set now: ${set > 0 ? '+' : ''}${set} ms`;
    this.count();
    this.node.showModal();
    this.pad.focus({ focusVisible: false });
    this.running = true;
    const step = () => {
      if (!this.running) return;
      this.frame();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  stop() {
    this.running = false;
  }

  frame() {
    const { ctx, clock } = this.engine;
    while (this.origin + this.scheduled * BEAT < ctx.currentTime + 0.25) {
      const at = this.origin + this.scheduled * BEAT;
      if (at > ctx.currentTime) this.engine.effect('count', { at, level: 1.2 });
      this.scheduled += 1;
    }
    const beat = (clock.heardTimeAt(performance.now()) - this.shift / 1000 - this.origin) / BEAT;
    const phase = beat - Math.floor(beat);
    this.dot.style.transform = `translate(-50%, -50%) translateY(${(-62 * Math.sin(Math.PI * phase)).toFixed(2)}px)`;
    this.ring.style.opacity = (0.35 + 0.65 * Math.exp(-phase * 6)).toFixed(3);
  }

  // How many of the taps still needed have landed.
  count() {
    this.ticks.forEach((tick, i) => tick.classList.toggle('on', i < this.taps.length));
  }

  tap(event) {
    const stamp = event.timeStamp > 0 && performance.now() - event.timeStamp < 500 ? event.timeStamp : performance.now();
    const beat = (this.engine.clock.heardTimeAt(stamp) - this.origin) / BEAT;
    const nearest = Math.round(beat);
    if (nearest < 1) return;
    this.taps.push((beat - nearest) * BEAT * 1000);
    if (this.taps.length > KEEP) this.taps.shift();
    this.count();
    const left = NEEDED - this.taps.length;
    if (left > 0) {
      this.text.textContent = `${left} more`;
      return;
    }
    const sorted = [...this.taps].sort((a, b) => a - b);
    const middle = sorted.slice(Math.floor(sorted.length * 0.25), Math.ceil(sorted.length * 0.75));
    const first = this.estimate === null;
    this.estimate = Math.round(middle.reduce((a, b) => a + b, 0) / middle.length);
    this.text.textContent = Math.abs(this.estimate) < 4 ? 'right on the beat' : `${Math.abs(this.estimate)} ms ${this.estimate > 0 ? 'late' : 'early'}`;
    // The ball joins the sound once, then stays put so that taps cannot chase it.
    if (first) this.shift = this.estimate;
    this.apply.disabled = false;
  }

  save() {
    this.store.setOffset(this.estimate);
    this.store.save();
    this.onSaved(this.estimate);
    this.node.close();
  }
}
