import { DEFAULTS } from '../store.js';
import { clockTime, grouped, h, percent } from './dom.js';
import { phraseRange, sections } from './practice.js';
import '../styles/hud.css';

const PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 6.5v11M15 6.5v11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const LOW = 0.35;       // light left below which the line warms
const WORD = 56;        // room the widest verdict needs beside its ring
const APART = 0.075;    // the closest two section marks may stand, as a share of the piece

const hidden = (node, hide) => { if (node.hidden !== hide) node.hidden = hide; };

export class Hud {
  constructor({ onPause }) {
    this.title = h('p.hud-title');
    this.by = h('p.hud-by');
    this.way = h('p.hud-way', { hidden: true });
    this.bar = h('i');
    this.part = h('span.part', { hidden: true });
    this.marks = h('span.marks', { 'aria-hidden': 'true' });
    this.progress = h('div.progress', this.part, this.bar, this.marks);
    this.left = h('p.hud-left', { hidden: true });
    this.combo = h('p.combo', { 'aria-hidden': 'true' });
    this.accuracy = h('p.accuracy', { 'aria-hidden': 'true' });
    this.life = h('i');
    this.lifeText = h('span.visually-hidden');
    this.health = h('div.health', { role: 'meter', 'aria-label': 'light left', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, this.life, this.lifeText);
    this.score = h('p.hud-score', { hidden: true });
    this.against = h('p.hud-against', { hidden: true });
    this.words = [0, 1, 2, 3].map(() => h('span.word', { 'aria-hidden': 'true' }));
    this.count = h('p.count', { 'aria-hidden': 'true' });
    this.pause = h('button.icon', { type: 'button', 'aria-label': 'Pause', onclick: onPause });
    this.pause.innerHTML = PAUSE;
    this.intro = h('div.intro', { hidden: true });
    this.node = h('section.screen.play', { 'aria-label': 'Performance' },
      h('header.hud',
        h('div.hud-song', this.title, this.by, this.way, this.progress, this.left),
        h('div.hud-mid', this.combo, this.accuracy, this.health),
        h('div.hud-end', this.pause, this.score, this.against)),
      this.count, this.intro, h('div.words', this.words));
    this.on = { ...DEFAULTS.hud };
    this.shown = {};
    this.shift = 'translate(0, -50%)';
  }

  // `how` is what App.play was given, `best` the earlier result on this chart or null.
  open(song, { session = null, how = {}, best = null } = {}) {
    Object.assign(this, { song, session, how, best });
    this.mode = session?.mode ?? null;
    this.duration = song.duration || 1;
    this.title.textContent = song.title;
    this.by.textContent = session?.playback ? 'watching a performance' : song.composer;
    this.combo.textContent = '';
    this.accuracy.textContent = '';
    this.score.textContent = '';
    this.against.textContent = '';
    this.way.textContent = '';
    this.bar.style.transform = 'scaleX(0)';
    this.life.style.transform = 'scaleX(1)';
    this.shown = {};
    this.last = null;
    this.words.forEach((w) => {
      w.getAnimations().forEach((a) => a.cancel());
      w.textContent = '';
    });
    // Short phrases are gathered so that the marks never crowd into a dotted line.
    let kept = 0;
    const marks = sections(song).slice(1, -1).filter((t) => {
      if (t - kept < this.duration * APART || this.duration - t < this.duration * APART) return false;
      kept = t;
      return true;
    });
    this.marks.replaceChildren(...marks.map((t) => h('b', { style: `left:${((t / this.duration) * 100).toFixed(2)}%` })));
    this.openPractice();
    this.openRun();
    this.refresh();
    if (this.mode?.health) this.setHealth(session.health);
  }

  // Which stretch is being looped, how fast, and which pass this is.
  openPractice() {
    const practice = this.session?.practice;
    hidden(this.part, !practice);
    if (!practice) return;
    const from = Math.max(practice.from, 0) / this.duration;
    const to = Math.min(practice.to, this.duration) / this.duration;
    this.part.style.left = `${(from * 100).toFixed(2)}%`;
    this.part.style.width = `${(Math.max(to - from, 0.01) * 100).toFixed(2)}%`;
    this.passed = this.how.practice?.passed ?? 0;
    this.lastPass = null;
    this.paintPractice();
  }

  paintPractice() {
    const { from, to, rate } = this.session.practice;
    const loops = this.how.practice?.loops;
    const speed = rate < 1 ? ` at ${Math.round(rate * 100)}%` : '';
    const pass = `pass ${this.passed + 1}${loops ? ` of ${loops}` : ''}`;
    this.by.textContent = `practising ${phraseRange(this.song, from, to)}${speed}`;
    this.way.textContent = this.lastPass === null ? pass : `${pass}, last one ${percent(this.lastPass)}`;
  }

  openRun() {
    const run = this.how.run;
    if (!run || this.session?.practice) return;
    const at = run.pieces.length + 1;
    this.way.textContent = run.set ? `${at} of ${run.set.songs.length} in ${run.set.name}` : `piece ${at}, without end`;
  }

  // Reads the on-screen settings again; safe to call while paused.
  refresh() {
    this.on = { ...DEFAULTS.hud, ...this.session?.settings.hud };
    const calm = Boolean(this.mode?.calm);
    const { on } = this;
    this.node.classList.toggle('calm', calm);
    this.node.classList.toggle('marked', on.sections);
    hidden(this.way, calm || !this.way.textContent);
    hidden(this.combo, !on.combo);
    hidden(this.health, calm || !this.mode?.health);
    hidden(this.left, calm || !on.time || Boolean(this.session?.practice));
    // A practice pass and a recording being watched have no score of their own to chase.
    const chasing = !calm && !this.session?.practice && !this.session?.playback;
    hidden(this.score, calm || !on.score || Boolean(this.session?.practice));
    hidden(this.against, !chasing || !on.best || !(this.session?.ghost || this.best));
    if (!on.words) this.words.forEach((w) => w.getAnimations().forEach((a) => a.cancel()));
    this.shown = { life: this.shown.life };
    if (this.last) this.update(...this.last);
  }

  place(stage) {
    const round = stage.paths === stage.circle;
    const spots = [0, 1, 2, 3].map((lane) => stage.verdict(lane));
    // Where the last lane has no room beside its ring, every word sits above its own instead.
    const above = !round && spots[3].x + WORD > stage.width;
    const centred = round || above;
    this.shift = centred ? 'translate(-50%, -50%)' : 'translate(0, -50%)';
    this.words.forEach((word, lane) => {
      let { x, y } = spots[lane];
      if (above) {
        const target = stage.target(lane);
        x = target.x;
        y = target.y - stage.ringSize - 16;
      }
      word.classList.toggle('centred', centred);
      word.style.left = `${x}px`;
      word.style.top = `${y}px`;
    });
    this.count.style.left = `${stage.width / 2}px`;
    this.count.style.top = `${(stage.paths.top + stage.contact) / 2}px`;
  }

  // One verdict at a time: a new one hurries the others out, except a chord's other half.
  say(lane, text, delta = 0) {
    if (!this.on.words) return;
    const word = this.words[lane];
    for (const other of this.words) {
      if (other === word) continue;
      for (const a of other.getAnimations()) if (a.currentTime > 60) a.updatePlaybackRate(3.5);
    }
    word.replaceChildren(text);
    if (text === 'great' || text === 'good') word.append(h('small', delta < 0 ? 'early' : 'late'));
    word.dataset.grade = text;
    word.getAnimations().forEach((a) => a.cancel());
    const at = (x) => `${this.shift} translateX(${x}px)`;
    word.animate([
      { opacity: 0, transform: at(-5) },
      { opacity: 1, transform: at(0), offset: 0.14 },
      { opacity: 0.9, transform: at(1), offset: 0.55 },
      { opacity: 0, transform: at(4) },
    ], { duration: text === 'perfect' ? 420 : 620, easing: EASE });
  }

  beat(left) {
    this.count.textContent = left;
    this.count.getAnimations().forEach((a) => a.cancel());
    this.count.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1.14)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.18 },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.96)' },
    ], { duration: 820, easing: EASE });
  }

  // Called every frame: only what has changed is written.
  update(score, progress) {
    this.last = [score, progress];
    const { shown } = this;
    const along = Math.round(Math.min(Math.max(progress, 0), 1) * 2000);
    if (along !== shown.along) {
      shown.along = along;
      this.bar.style.transform = `scaleX(${along / 2000})`;
    }
    if (this.mode?.calm) return;
    if (score.combo !== shown.combo) {
      const grew = score.combo > shown.combo;
      shown.combo = score.combo;
      this.combo.textContent = score.combo >= 4 ? score.combo : '';
      if (grew && score.combo >= 10 && score.combo % 10 === 0) this.swell(1.16);
    }
    const accuracy = score.judged ? percent(score.accuracy) : '';
    if (accuracy !== shown.accuracy) {
      shown.accuracy = accuracy;
      this.accuracy.textContent = accuracy;
    }
    if (!this.score.hidden) {
      const value = score.value;
      if (value !== shown.score) {
        shown.score = value;
        this.score.textContent = grouped(value);
      }
    }
    if (!this.against.hidden) this.compare(score);
    if (!this.left.hidden) {
      const left = Math.max(0, Math.ceil(this.duration * (1 - along / 2000)));
      if (left !== shown.left) {
        shown.left = left;
        this.left.textContent = `${clockTime(left)} left`;
      }
    }
  }

  // Against the ghost note for note; otherwise against the pace a best of that score implies.
  compare(score) {
    const ghost = this.session?.ghost;
    let diff = null;
    if (score.judged) diff = score.value - (ghost ? ghost.score : Math.round((this.best.score * score.judged) / score.total));
    if (diff === this.shown.diff) return;
    this.shown.diff = diff;
    if (diff === null) {
      this.against.textContent = '';
      return;
    }
    const who = ghost ? (this.how.duel ? 'them' : 'your ghost') : 'your best';
    this.against.textContent = diff === 0 ? `level with ${who}` : `${grouped(Math.abs(diff))} ${diff > 0 ? 'ahead of' : 'behind'} ${who}`;
    this.against.classList.toggle('behind', diff < 0);
  }

  follow(session, songTime) {
    session.ghost?.at(songTime);
    if (this.mode?.health) this.setHealth(session.health);
  }

  setHealth(value) {
    const left = Math.round(Math.min(Math.max(value, 0), 1) * 100);
    if (left === this.shown.life) return;
    this.shown.life = left;
    this.life.style.transform = `scaleX(${left / 100})`;
    this.health.classList.toggle('low', left < LOW * 100);
    this.health.setAttribute('aria-valuenow', left);
    this.lifeText.textContent = `${left}% of your light left`;
  }

  looped(pass) {
    if (!this.session?.practice) return;
    this.passed += 1;
    this.lastPass = pass.summary.accuracy;
    this.paintPractice();
  }

  milestone() {
    if (this.on.combo) this.swell(1.3);
  }

  swell(from) {
    this.combo.animate([{ transform: `scale(${from})` }, { transform: 'scale(1)' }], { duration: 420, easing: EASE });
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
