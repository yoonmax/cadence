// Where you have been and what is open to you: today's piece first, then the whole library as
// one drawing, then what has been earned. Nothing here counts what was missed.

import { grouped, h, percent } from './dom.js';
import { ACHIEVEMENTS, MASTERY, challengeDone, daily, mastery, stats, unlockProgress, weekly } from '../data/progress.js';
import { MARATHONS, bestRun } from '../game/runs.js';
import { LEVELS } from '../game/song.js';
import { COSMETICS } from '../look/registry.js';
import '../styles/journey.css';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const SHELF_ORDER = ['ncs', 'popular', 'classics', 'yours'];
const KIND_NAMES = { env: 'place', keys: 'keys', notes: 'notes', hits: 'touch', lanes: 'lanes', trail: 'trail' };

const plural = (n, word, many = `${word}s`) => `${grouped(n)} ${n === 1 ? word : many}`;

function lasting(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return plural(minutes, 'minute');
  const rest = minutes % 60;
  return rest ? `${plural(Math.floor(minutes / 60), 'hour')} and ${plural(rest, 'minute')}` : plural(Math.floor(minutes / 60), 'hour');
}

function earnLine({ kind, need, rank }) {
  if (kind === 'songs') return `finish ${need} different pieces`;
  if (kind === 'combo') return `reach a combo of ${need}`;
  if (kind === 'full') return need > 1 ? `finish ${need} charts without a miss` : 'finish a piece without a miss';
  return need > 1 ? `earn rank ${rank} on ${need} charts` : `earn a rank ${rank}`;
}

// How far along each goal is, for the goals that can be counted.
function measures(store, songs, totals) {
  const voices = new Map();
  const hard = new Set();
  const stars = new Map(songs.map((s) => [s.id, s.stars]));
  for (const table of [store.best, store.ranks?.precision, store.ranks?.pulse, store.progress.cleared]) {
    for (const [key, levels] of Object.entries(table ?? {})) {
      for (const [level, result] of Object.entries(levels ?? {})) {
        if (!stars.has(key) || key.startsWith('my-')) continue;
        if (!voices.has(key)) voices.set(key, new Set());
        voices.get(key).add(level);
        if ((result.rank === 'S' || result.rank === 'A') && stars.get(key)[level] >= 7) hard.add(`${key} ${level}`);
      }
    }
  }
  const endless = Object.values(store.runs?.endless ?? {}).reduce((most, run) => Math.max(most, run.pieces), 0);
  return {
    unbroken: [totals.maxCombo, 250],
    'long-line': [totals.maxCombo, 500],
    repertoire: [totals.songs, 10],
    'well-read': [totals.songs, 30],
    virtuoso: [hard.size, 5],
    'three-voices': [Math.max(0, ...[...voices.values()].map((v) => v.size)), LEVELS.length],
    onward: [endless, 5],
    'seven-evenings': [totals.days, 7],
    'an-hour': [Math.floor(totals.seconds / 60), 60],
  };
}

// new Journey(shell)
export class Journey {
  constructor(shell) {
    this.shell = shell;
    this.marks = [];
    this.at = -1;
    this.today = h('section.j-today', { 'aria-label': 'Challenges' });
    this.canvas = h('canvas.j-canvas', { tabIndex: 0, role: 'slider', 'aria-label': 'Mastery of every piece. Arrow keys move between pieces, enter plays.' });
    this.said = h('p.j-said');
    this.playMarked = h('button.quiet.j-play', { type: 'button', onclick: () => this.playAt(this.at) });
    this.tally = h('p.j-tally');
    this.words = h('section.j-words', { 'aria-label': 'Over time' });
    this.feats = h('section.j-feats', { 'aria-label': 'Achievements' });
    this.unlocks = h('section.j-unlocks', { 'aria-label': 'To unlock' });
    this.scroll = h('div.j-scroll',
      h('div.j-page',
        h('header.j-head', h('h2', 'journey'), h('button.quiet', { type: 'button', onclick: () => shell.back() }, 'back')),
        this.today,
        h('section.j-field', { 'aria-label': 'Mastery' }, h('h3', 'the catalogue'), this.canvas, this.said, this.playMarked, this.tally),
        this.words, this.feats, this.unlocks));
    this.node = h('section.screen.journey', { 'aria-label': 'Journey' },
      h('button.wordmark', { type: 'button', onclick: () => shell.back(), 'aria-label': 'Back' }, 'cadence.'),
      this.scroll);
    this.bind();
  }

  bind() {
    const { canvas } = this;
    const nearest = (e) => {
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      let best = -1;
      let near = 30;
      this.marks.forEach((mark, i) => {
        const away = Math.hypot(mark.x - x, mark.y - y);
        if (away < near) {
          near = away;
          best = i;
        }
      });
      return best;
    };
    const touch = (e) => {
      const i = nearest(e);
      if (i >= 0) this.choose(i);
    };
    canvas.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && touch(e));
    canvas.addEventListener('pointerdown', touch);
    canvas.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const many = this.marks.length;
      if (step) {
        e.preventDefault();
        this.choose((this.at + step + many) % many);
        this.shell.sound('notch', { level: 0.14 });
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        this.choose(e.key === 'Home' ? 0 : many - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.playAt(this.at);
      }
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  show() {
    const { store, songs } = this.shell;
    const totals = stats(store);
    this.fillChallenges();
    this.fillField();
    this.fillWords(totals);
    this.fillFeats(totals, songs);
    this.fillUnlocks();
    this.scroll.scrollTop = 0;
    requestAnimationFrame(() => {
      this.draw();
      this.today.querySelector('button')?.focus({ preventScroll: true, focusVisible: false });
    });
  }

  hide() {
    this.settle?.();
  }

  place() {
    this.draw();
  }

  // The button waits with the piece, and is itself again once it plays, fails or is left.
  async start(button, entry, level, how) {
    this.settle?.();
    const label = button.textContent;
    button.textContent = 'loading';
    button.disabled = true;
    const settle = () => {
      button.textContent = label;
      button.disabled = false;
      if (this.settle === settle) this.settle = null;
    };
    this.settle = settle;
    await this.shell.play(entry, level, how);
    if (this.settle === settle) settle();
  }

  fillChallenges() {
    const { store, songs } = this.shell;
    const now = Date.now();
    const blocks = [['today', daily(now, songs)], ['this week', weekly(now, songs)]].map(([when, item]) => {
      const entry = item && this.shell.entry(item.song);
      if (!entry) return null;
      const done = challengeDone(store, item);
      const button = h(`button.pill${done ? '' : '.primary'}`, { type: 'button' }, h('span.pill-label', done ? 'play again' : 'play'));
      button.addEventListener('click', () => this.start(button.firstChild, entry, item.level, { mode: item.mode }));
      button.setAttribute('aria-label', `Play ${entry.title} on ${item.level}, ${when}'s challenge`);
      return h(`div.j-challenge${done ? '.done' : ''}`,
        h('div',
          h('p.j-when', done ? `${when}, done` : when),
          h('p.j-piece', entry.title),
          h('p.j-goal', `${item.text}, on ${item.level}`)),
        button);
    });
    this.today.replaceChildren(...blocks.filter(Boolean));
  }

  fillField() {
    const { store, songs } = this.shell;
    const chosen = this.marks[this.at]?.song.id ?? store.last.song;
    this.marks = [...songs]
      .sort((a, b) => SHELF_ORDER.indexOf(a.shelf) - SHELF_ORDER.indexOf(b.shelf))
      .map((song) => ({ song, level: mastery(store, song), x: 0, y: 0 }));
    const counts = MASTERY.map((_, i) => this.marks.filter((m) => m.level === i).length);
    const reached = MASTERY.map(({ name }, i) => (i && counts[i] ? `${counts[i]} ${name}` : '')).filter(Boolean);
    this.tally.textContent = reached.length
      ? `${reached.join(', ')}, and ${counts[0]} still to hear. a mark brightens as you master its piece.`
      : `${plural(this.marks.length, 'piece')}, each a point of light that brightens as you master it.`;
    this.canvas.setAttribute('aria-valuemin', '0');
    this.canvas.setAttribute('aria-valuemax', String(this.marks.length - 1));
    this.at = -1;
    this.choose(Math.max(this.marks.findIndex((m) => m.song.id === chosen), 0));
  }

  choose(i) {
    if (i === this.at || !this.marks[i]) return;
    this.at = i;
    const { song, level } = this.marks[i];
    const { name, next } = MASTERY[level];
    const text = `${song.title}: ${name}.${next ? ` next, ${next}.` : ''}`;
    this.said.textContent = text;
    this.canvas.setAttribute('aria-valuenow', String(i));
    this.canvas.setAttribute('aria-valuetext', text);
    this.playMarked.textContent = `play it on ${this.levelFor(level)}`;
    this.draw();
  }

  levelFor(level) {
    return level === 0 ? 'easy' : level < 4 ? 'normal' : 'hard';
  }

  playAt(i) {
    const mark = this.marks[i];
    if (!mark) return;
    this.start(this.playMarked, mark.song, this.levelFor(mark.level), { mode: 'standard' });
  }

  // A sunflower of pieces: every one has its own place, shelf by shelf from the middle out.
  draw() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height || !this.marks.length) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    const pen = this.canvas.getContext('2d');
    pen.scale(ratio, ratio);
    const step = (Math.min(width, height) / 2 - 14) / Math.sqrt(this.marks.length);
    const unit = Math.min(step / 24, 1.2);
    this.marks.forEach((mark, i) => {
      const r = step * Math.sqrt(i + 0.6);
      mark.x = width / 2 + Math.cos(i * GOLDEN) * r;
      mark.y = height / 2 + Math.sin(i * GOLDEN) * r;
      const { level, x, y, song } = mark;
      const tint = song.palette?.[0] ?? '#b8d4f5';
      const size = (level ? 3 + level * 1.05 : 3.4) * unit;
      if (level >= 2) {
        const halo = pen.createRadialGradient(x, y, 0, x, y, size * 3.4);
        halo.addColorStop(0, `${tint}${['', '', '40', '66', '8c', 'b3'][level]}`);
        halo.addColorStop(1, `${tint}00`);
        pen.fillStyle = halo;
        pen.fillRect(x - size * 3.4, y - size * 3.4, size * 6.8, size * 6.8);
      }
      pen.beginPath();
      pen.arc(x, y, size, 0, Math.PI * 2);
      if (!level) {
        pen.strokeStyle = 'rgba(185, 197, 218, 0.42)';
        pen.lineWidth = 1.1;
        pen.stroke();
      } else {
        pen.globalAlpha = [0, 0.5, 0.72, 0.9, 1, 1][level];
        pen.fillStyle = level >= 4 ? '#ffffff' : tint;
        pen.fill();
        pen.globalAlpha = 1;
      }
      if (level === 5) {
        pen.beginPath();
        pen.arc(x, y, size + 4 * unit, 0, Math.PI * 2);
        pen.strokeStyle = tint;
        pen.lineWidth = 1.2;
        pen.stroke();
      }
      if (i === this.at) {
        pen.beginPath();
        pen.arc(x, y, size + 7, 0, Math.PI * 2);
        pen.strokeStyle = '#edf3fa';
        pen.lineWidth = 1.2;
        pen.stroke();
      }
    });
  }

  fillWords(totals) {
    const { store } = this.shell;
    const lines = [];
    if (!totals.plays) lines.push('nothing yet. your numbers will gather here as you play.');
    else {
      lines.push(`you have played ${plural(totals.plays, 'time')}, for ${lasting(totals.seconds)}, on ${plural(totals.days, 'day')}.`);
      if (totals.charts) {
        const by = LEVELS.filter((l) => totals.completion[l]).map((l) => `${totals.completion[l]} on ${l}`).join(', ');
        lines.push(`you have finished ${plural(totals.songs, 'piece')}: ${by}.`);
      }
      if (totals.maxCombo) lines.push(`your longest combo is ${grouped(totals.maxCombo)}.`);
      if (totals.perfectShare !== null) lines.push(`${percent(totals.perfectShare)} of your touches have been perfect.`);
      if (totals.fullCombos) lines.push(`${plural(totals.fullCombos, 'chart')} without a single miss${totals.sRanks ? `, and ${plural(totals.sRanks, 'rank')} of S` : ''}.`);
      if (totals.streak.longest > 1) lines.push(`your longest run of days is ${totals.streak.longest}.`);
      if (totals.dailies || totals.weeklies) lines.push(`challenges met: ${totals.dailies} daily, ${totals.weeklies} weekly.`);
      for (const set of MARATHONS) {
        const best = LEVELS.map((level) => [level, bestRun(store, 'marathon', set.id, level)]).filter(([, run]) => run);
        for (const [level, run] of best) lines.push(`${set.name} on ${level}: ${grouped(run.score)} points, ${percent(run.accuracy)}.`);
      }
    }
    this.words.replaceChildren(h('h3', 'over time'), ...lines.map((line) => h('p', line)));
  }

  fillFeats(totals, songs) {
    const { store } = this.shell;
    const got = store.progress.achievements ?? {};
    const counted = measures(store, songs, totals);
    const items = [...ACHIEVEMENTS].sort((a, b) => Boolean(got[b.id]) - Boolean(got[a.id]));
    this.feats.replaceChildren(
      h('h3', `achievements, ${totals.achievements.earned} of ${totals.achievements.total}`),
      h('ul', items.map(({ id, name, line }) => {
        const earned = Boolean(got[id]);
        const [have, need] = counted[id] ?? [0, 0];
        const part = !earned && need > 1 && have > 0;
        return h(`li${earned ? '.earned' : ''}`,
          h('p.j-name', name, earned && h('span.visually-hidden', ', earned')),
          h('p.j-line', line),
          part && h('p.j-part', h('i', { 'aria-hidden': 'true', style: `--at:${Math.min(have / need, 1)}` }), `${Math.min(have, need)} of ${need}`));
      })));
  }

  fillUnlocks() {
    const { store } = this.shell;
    const items = [];
    for (const [kind, list] of Object.entries(COSMETICS)) {
      for (const item of list) {
        const at = unlockProgress(store, kind, item.id);
        if (at) items.push({ kind, item, at, done: at.have >= at.need });
      }
    }
    items.sort((a, b) => a.done - b.done || b.at.have / b.at.need - a.at.have / a.at.need);
    this.unlocks.replaceChildren(
      h('h3', items.some((i) => !i.done) ? 'to unlock' : 'unlocked'),
      h('ul', items.map(({ kind, item, at, done }) => h(`li${done ? '.earned' : ''}`,
        h('p.j-name', item.name, h('small', ` ${KIND_NAMES[kind]}`)),
        h('p.j-line', done ? 'yours' : earnLine(at)),
        !done && at.need > 1 && at.have > 0 && h('p.j-part', h('i', { 'aria-hidden': 'true', style: `--at:${at.have / at.need}` }), `${at.have} of ${at.need}`)))),
      h('button.quiet.j-studio', { type: 'button', onclick: () => this.shell.open('studio') }, 'try them on in appearance'));
  }
}
