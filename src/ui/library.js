import { clockTime, grouped, h, percent } from './dom.js';
import { LEVELS } from '../game/song.js';

const SHELVES = { ncs: 'ncs releases', popular: 'popular songs', classics: 'piano classics' };

export class Library {
  constructor({ songs, store, onSelect, onPlay, onBack }) {
    Object.assign(this, { songs, store, onSelect, onPlay });
    this.index = Math.max(0, songs.findIndex((s) => s.id === store.last.song));
    this.level = LEVELS.includes(store.last.level) ? store.last.level : 'normal';
    this.rows = songs.map((song, i) => h('button.song', {
      type: 'button', 'data-song': song.id, 'aria-pressed': 'false', onclick: () => this.choose(i, true),
    },
    h('span.song-title', song.title),
    h('span.song-by', song.year ? `${song.short}, ${song.year}` : song.short),
    h('span.song-end', h('span.song-rank'), h('span.song-time', clockTime(song.duration)))));
    this.work = h('p.work');
    this.extent = h('p.extent');
    this.best = h('p.best');
    this.levels = LEVELS.map((level) => h('button.level', {
      type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => this.setLevel(level),
    }, h('span', level), h('span.weight', { 'aria-hidden': 'true' })));
    this.play = h('button.pill.primary', { type: 'button', onclick: () => onPlay(this.song, this.level) }, h('span.pill-label', 'play'));
    this.node = h('section.screen.library', { 'aria-label': 'Choose a piece' },
      h('button.wordmark', { type: 'button', onclick: onBack, 'aria-label': 'Back to menu' }, 'cadence.'),
      this.list = h('nav.songs', { 'aria-label': 'Pieces' }, Object.entries(SHELVES).map(([shelf, name]) => [
        h('h2.shelf', name), ...this.rows.filter((_, i) => songs[i].shelf === shelf),
      ]).flat()),
      h('div.panel',
        h('div.panel-text', this.work, this.extent),
        h('div.levels', { role: 'radiogroup', 'aria-label': 'Difficulty' }, this.levels),
        h('div.panel-go', this.play, this.best)));
    this.node.addEventListener('keydown', (e) => this.keyDown(e));
  }

  get song() {
    return this.songs[this.index];
  }

  show() {
    this.choose(this.index, false, true);
    const row = this.rows[this.index];
    row.focus({ preventScroll: true, focusVisible: false });
    this.list.scrollTop = row.offsetTop - (this.list.clientHeight - row.offsetHeight) / 2;
  }

  choose(i, byHand = false, quiet = false) {
    const same = i === this.index && byHand;
    this.index = i;
    this.rows.forEach((row, k) => row.setAttribute('aria-pressed', String(k === i)));
    this.refresh();
    this.onSelect(this.song, { quiet, same });
  }

  setLevel(level) {
    this.level = level;
    this.refresh();
    this.onSelect(this.song, { quiet: true, tick: true });
  }

  refresh() {
    const { song, level } = this;
    this.store.last = { song: song.id, level };
    this.store.save();
    this.work.textContent = song.work;
    this.extent.textContent = song.extent;
    this.levels.forEach((node, i) => {
      const own = LEVELS[i];
      node.setAttribute('aria-checked', String(own === level));
      node.tabIndex = own === level ? 0 : -1;
      node.lastChild.textContent = song.stars[own];
      node.setAttribute('aria-label', `${own}, difficulty ${song.stars[own]} of 10`);
    });
    const best = this.store.bestFor(song.id, level);
    this.best.textContent = best ? `best ${grouped(best.score)}, ${percent(best.accuracy)}` : 'not played yet';
    this.songs.forEach((s, i) => {
      const ranks = LEVELS.map((l) => this.store.bestFor(s.id, l)?.rank).filter(Boolean).sort((a, b) => 'SABC'.indexOf(a) - 'SABC'.indexOf(b));
      this.rows[i].querySelector('.song-rank').textContent = ranks[0] || '';
    });
  }

  setLoading(progress) {
    this.play.disabled = progress !== null;
    this.play.style.setProperty('--fill', progress ?? 0);
    this.play.classList.toggle('loading', progress !== null);
    this.play.firstChild.textContent = progress === null ? 'play' : 'loading';
  }

  keyDown(event) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const turn = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) {
      event.preventDefault();
      const i = (this.index + step + this.songs.length) % this.songs.length;
      this.choose(i, true);
      this.rows[i].focus({ preventScroll: false });
    } else if (turn) {
      event.preventDefault();
      const i = Math.min(2, Math.max(0, LEVELS.indexOf(this.level) + turn));
      this.setLevel(LEVELS[i]);
    } else if (event.key === 'Enter' && event.target.classList.contains('song') && event.target === this.rows[this.index]) {
      event.preventDefault();
      if (!this.play.disabled) this.onPlay(this.song, this.level);
    }
  }
}
