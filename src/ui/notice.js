import { h } from './dom.js';

const STAY = 3000;

// Quiet lines at the top edge, one at a time: something earned, saved or gone wrong.
export class Notices {
  constructor({ sound, say }) {
    this.sound = sound;
    this.say = say;
    this.queue = [];
    this.title = h('p.notice-title');
    this.line = h('p.notice-line');
    this.node = h('div.notice', { 'aria-hidden': 'true' }, this.title, this.line);
  }

  // `now` lets a line through during a performance: something about the performance itself.
  add({ title, line = '', sound = null }, now = false) {
    if (now) this.queue.unshift({ title, line, sound, now });
    else this.queue.push({ title, line, sound });
    this.say(line ? `${title}. ${line}` : title);
    if (!this.busy) this.next();
  }

  // Nothing appears over a performance; what was earned waits for the end of it.
  hold(held) {
    this.held = held;
    if (!held && !this.busy) this.next();
  }

  next() {
    const item = this.held && !this.queue[0]?.now ? null : this.queue.shift();
    this.busy = Boolean(item);
    if (!item) return;
    this.title.textContent = item.title;
    this.line.textContent = item.line;
    this.node.classList.add('on');
    if (item.sound) this.sound(item.sound);
    setTimeout(() => {
      this.node.classList.remove('on');
      setTimeout(() => this.next(), 320);
    }, STAY);
  }
}
