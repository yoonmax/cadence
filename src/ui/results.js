import { grouped, h, percent } from './dom.js';

export class Results {
  constructor({ onAgain, onLibrary, onMenu, onImage, onCorrect }) {
    this.song = h('h2.r-song');
    this.level = h('p.r-level');
    this.score = h('p.r-score');
    this.flag = h('p.r-flag');
    this.accuracy = h('dd');
    this.combo = h('dd');
    this.counts = ['perfect', 'great', 'good', 'miss'].map((name) => ({ name, value: h('dd') }));
    this.tip = h('p.r-tip');
    this.rank = h('p.r-rank');
    this.again = h('button.pill.primary', { type: 'button', onclick: onAgain }, h('span.pill-label', 'play again'));
    this.node = h('section.screen.results', { 'aria-label': 'Results' },
      h('button.wordmark', { type: 'button', onclick: onMenu, 'aria-label': 'Return to menu' }, 'cadence.'),
      h('div.r-body',
        h('div.r-head', this.song, this.level),
        h('div', this.score, this.flag),
        h('dl.r-main', h('div', h('dt', 'accuracy'), this.accuracy), h('div', h('dt', 'longest combo'), this.combo)),
        h('dl.r-counts', this.counts.map(({ name, value }) => h('div', { 'data-grade': name }, h('dt', name), value))),
        this.tip,
        h('div.r-actions', this.again,
          h('button.quiet', { type: 'button', onclick: onLibrary }, 'choose another'),
          h('button.quiet', { type: 'button', onclick: onImage }, 'save image'))),
      this.rank);
    this.correct = h('button.inline', {
      type: 'button',
      onclick: () => {
        onCorrect(this.drift);
        this.tip.textContent = 'corrected. your next performance will line up.';
        this.again.focus({ focusVisible: false });
      },
    }, 'correct it');
  }

  show({ info: song, level, summary, best: isBest, had }) {
    this.song.textContent = song.title;
    this.level.textContent = `${song.composer}, ${level}`;
    this.rank.textContent = summary.rank;
    this.rank.setAttribute('aria-label', `Rank ${summary.rank}`);
    this.accuracy.textContent = percent(summary.accuracy);
    this.combo.textContent = `${summary.maxCombo} of ${summary.total}`;
    this.counts.forEach(({ name, value }) => { value.textContent = summary.counts[name]; });
    this.flag.textContent = summary.fullCombo ? 'every note, unbroken' : isBest && had ? 'your best yet' : '';
    const ms = Math.round(summary.meanOffset * 1000);
    this.tip.replaceChildren();
    this.drift = ms;
    if (Math.abs(ms) >= 12 && summary.counts.miss < summary.total / 2) {
      this.tip.append(`you play about ${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}. `, this.correct);
    }
    this.countUp(summary.score);
  }

  countUp(value) {
    cancelAnimationFrame(this.ticker);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.score.setAttribute('aria-label', grouped(value));
    if (reduced) {
      this.score.textContent = grouped(value);
      return;
    }
    const began = performance.now() + 350;
    const step = (now) => {
      const t = Math.min(Math.max((now - began) / 1300, 0), 1);
      this.score.textContent = grouped(value * (1 - (1 - t) ** 4));
      if (t < 1) this.ticker = requestAnimationFrame(step);
    };
    step(performance.now());
  }

  place(stage) {
    this.rank.style.left = `${stage.portrait.x.target}px`;
    this.rank.style.top = `${stage.portrait.y.target}px`;
    this.rank.style.fontSize = `${stage.portrait.radius.target * 0.52}px`;
  }
}
