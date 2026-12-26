import { h, percent } from './dom.js';

const PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 6.5v11M15 6.5v11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

export class Hud {
  constructor({ onPause }) {
    this.title = h('p.hud-title');
    this.by = h('p.hud-by');
    this.bar = h('i');
    this.combo = h('p.combo', { 'aria-hidden': 'true' });
    this.accuracy = h('p.accuracy', { 'aria-hidden': 'true' });
    this.words = [0, 1, 2, 3].map(() => h('span.word', { 'aria-hidden': 'true' }));
    this.count = h('p.count', { 'aria-hidden': 'true' });
    this.pause = h('button.icon', { type: 'button', 'aria-label': 'Pause', onclick: onPause });
    this.pause.innerHTML = PAUSE;
    this.intro = h('div.intro', { hidden: true });
    this.node = h('section.screen.play', { 'aria-label': 'Performance' },
      h('header.hud', h('div.hud-song', this.title, this.by, h('div.progress', this.bar)), h('div.hud-mid', this.combo, this.accuracy), this.pause),
      this.count, this.intro, h('div.words', this.words));
    this.shownCombo = -1;
    this.shownAccuracy = '';
  }

  open(song) {
    this.title.textContent = song.title;
    this.by.textContent = song.composer;
    this.combo.textContent = '';
    this.accuracy.textContent = '';
    this.bar.style.transform = 'scaleX(0)';
    this.shownCombo = -1;
    this.shownAccuracy = '';
    this.words.forEach((w) => {
      w.getAnimations().forEach((a) => a.cancel());
      w.textContent = '';
    });
  }

  place(stage) {
    this.words.forEach((word, lane) => {
      const { x, y } = stage.target(lane);
      word.style.left = `${x + stage.ringSize + 10}px`;
      word.style.top = `${y}px`;
    });
    const { x, y } = { x: stage.width / 2, y: (stage.paths.top + stage.contact) / 2 };
    this.count.style.left = `${x}px`;
    this.count.style.top = `${y}px`;
  }

  // One verdict at a time: a new one hurries the others out, except a chord's other half.
  say(lane, text, delta = 0) {
    const word = this.words[lane];
    for (const other of this.words) {
      if (other === word) continue;
      for (const a of other.getAnimations()) if (a.currentTime > 60) a.updatePlaybackRate(3.5);
    }
    word.replaceChildren(text);
    if (text === 'great' || text === 'good') word.append(h('small', delta < 0 ? 'early' : 'late'));
    word.dataset.grade = text;
    word.getAnimations().forEach((a) => a.cancel());
    word.animate([
      { opacity: 0, transform: 'translate(-5px, -50%)' },
      { opacity: 1, transform: 'translate(0, -50%)', offset: 0.14 },
      { opacity: 0.9, transform: 'translate(1px, -50%)', offset: 0.55 },
      { opacity: 0, transform: 'translate(4px, -50%)' },
    ], { duration: text === 'perfect' ? 420 : 620, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }

  beat(left) {
    this.count.textContent = left;
    this.count.getAnimations().forEach((a) => a.cancel());
    this.count.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1.14)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.18 },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.96)' },
    ], { duration: 820, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }

  update(score, progress) {
    this.bar.style.transform = `scaleX(${Math.min(Math.max(progress, 0), 1).toFixed(4)})`;
    if (score.combo !== this.shownCombo) {
      const grew = score.combo > this.shownCombo;
      this.shownCombo = score.combo;
      this.combo.textContent = score.combo >= 4 ? score.combo : '';
      if (grew && score.combo >= 10 && score.combo % 10 === 0) {
        this.combo.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      }
    }
    const accuracy = score.judged ? percent(score.accuracy) : '';
    if (accuracy !== this.shownAccuracy) {
      this.shownAccuracy = accuracy;
      this.accuracy.textContent = accuracy;
    }
  }

  showIntro(keys, touch) {
    this.intro.replaceChildren(
      h('p.intro-lead', 'when a light meets its ring, play the key beneath it'),
      h('p.intro-more', touch ? 'tap to play. long lights ask you to hold.' : `your keys are ${keys.slice(0, 3).join(', ')} and ${keys[3]}. long lights ask you to hold.`),
      h('p.intro-go', touch ? 'tap any key to start' : 'press any of them to start'));
    this.intro.hidden = false;
  }

  hideIntro() {
    this.intro.hidden = true;
  }
}
