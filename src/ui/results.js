import { clockTime, grouped, h, keyName, percent } from './dom.js';
import { LAYOUTS, POSTERS, compose, exportImage, fileName, imageOf } from './export.js';
import { MASTERY, history } from '../data/progress.js';
import { rankFor } from '../game/score.js';
import { LENIENCY } from '../game/replay.js';
import { WINDOWS } from '../game/judge.js';
import '../styles/results.css';

const LANE_NAMES = ['far left', 'second', 'third', 'far right'];
const INK = { white: '#edf3fa', frost: '#b8d4f5', lavender: '#c8b8ef', mint: '#b4dacc', soft: '#b9c5da', faint: '#8f9db8', line: 'rgba(184, 212, 245, 0.16)' };
const FONT = '14px "Outfit Variable", system-ui, sans-serif';
const BUILD_MS = 5500;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ms = (seconds) => Math.round(Math.abs(seconds) * 1000);
const side = (seconds) => (seconds < 0 ? 'early' : 'late');
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

// One honest sentence about the performance, apart from the offer to correct the timing.
export function advise({ insight, summary }, offered) {
  if (!insight) return null;
  const found = insight.advice.find((a) => !(offered && a.kind === 'timing'));
  if (found) return found;
  const { miss, good, perfect } = summary.counts;
  if (summary.fullCombo && perfect === summary.total) return null;
  if (insight.hardest !== null && insight.sections[insight.hardest].accuracy < 0.97) {
    return { kind: 'section', section: insight.hardest, text: `part ${insight.hardest + 1} of ${insight.sections.length} is the one to work on` };
  }
  if (summary.fullCombo) {
    const off = summary.total - perfect;
    return { kind: 'tighten', text: `nothing was missed. ${off === 1 ? '1 touch was' : `${off} touches were`} a little off perfect` };
  }
  if (miss) return { kind: 'miss', text: `${plural(miss, 'note')} went by. slower practice will catch ${miss === 1 ? 'it' : 'them'}.` };
  if (good > perfect) return { kind: 'loose', text: 'most touches were close rather than exact. listen for the beat under the tune.' };
  return null;
}

// What this way of playing has to say for itself.
function tale(outcome) {
  const { mode, summary, run, ghost, duel, category, had, notes, events, song, level } = outcome;
  if (run) {
    const done = run.set ? `${run.pieces.length} of ${run.set.songs.length} pieces` : plural(run.pieces.length, 'piece');
    return `${done}, ${clockTime(run.totals.seconds)} of music`;
  }
  if (mode.calm) return `that was ${mode.name}. nothing is counted, so there is nothing to beat.`;
  if (mode.id === 'practice') return 'practice keeps no score.';
  if (mode.id === 'survival') {
    if (!summary.fell) return `you came through with ${Math.round((summary.health ?? 0) * 100)}% of your light.`;
    const at = events.at(-1)?.at ?? 0;
    const share = Math.round(clamp(at / (song.duration || 1), 0, 1) * 100);
    return `the light went out at ${clockTime(Math.max(at, 0))}, ${share}% of the way through.`;
  }
  if (duel && ghost) {
    const gap = summary.score - ghost.score;
    if (!gap) return 'level with their run, to the point.';
    return gap > 0 ? `${grouped(gap)} points ahead of their run.` : `${grouped(-gap)} points behind their run.`;
  }
  if (mode.id === 'ghost') {
    if (!ghost) return 'this run is the ghost you will race next time.';
    const gap = summary.score - ghost.score;
    if (!gap) return 'you finished level with your earlier self.';
    return gap > 0 ? `${grouped(gap)} points ahead of your earlier self.` : `${grouped(-gap)} points behind your earlier self.`;
  }
  if (mode.id === 'precision') {
    const within = Math.round(WINDOWS.perfect * LENIENCY[level] * mode.windows * 1000);
    return `half the room for error: perfect meant within ${within} ms.`;
  }
  if (mode.id === 'pulse') return 'played in the circle, and kept with your pulse scores.';
  if (!category) return 'nothing was kept from this one.';
  if (had && !outcome.best && summary.score < had.score && notes.length) return `${grouped(had.score - summary.score)} points short of your best.`;
  return '';
}

// A drawing that can be read: point at it, touch it, or move along it with the arrow keys.
class Plot {
  constructor(name, title, { onChoose, sound } = {}) {
    this.canvas = h('canvas', { tabIndex: 0, role: 'slider', 'aria-label': title });
    this.readout = h('p.readout', { 'aria-hidden': 'true' });
    this.node = h(`figure.plot.plot-${name}`, h('figcaption', h('h3', title), this.readout), this.canvas);
    this.onChoose = onChoose;
    const point = (e) => {
      if (!this.data) return;
      const box = this.canvas.getBoundingClientRect();
      this.set(this.data.locate(e.clientX - box.left, box.width, e.clientY - box.top, box.height));
    };
    this.canvas.addEventListener('pointermove', (e) => (e.pointerType === 'mouse' || e.buttons) && point(e));
    this.canvas.addEventListener('pointerdown', (e) => {
      point(e);
      this.choose();
    });
    this.canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.set(this.data?.kept ?? -1));
    this.canvas.addEventListener('keydown', (e) => {
      if (!this.data) return;
      const { count } = this.data;
      const from = this.at;
      const to = {
        ArrowLeft: from < 0 ? count - 1 : from - 1, ArrowRight: from < 0 ? 0 : from + 1,
        ArrowDown: from < 0 ? count - 1 : from - 1, ArrowUp: from < 0 ? 0 : from + 1, Home: 0, End: count - 1,
      }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        this.set(clamp(to, 0, count - 1));
        this.choose();
        sound?.('notch', { level: 0.14 });
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.choose();
      }
    });
  }

  load(data) {
    this.data = data;
    this.node.hidden = !data.count;
    this.canvas.setAttribute('aria-valuemin', '0');
    this.canvas.setAttribute('aria-valuemax', String(Math.max(data.count - 1, 0)));
    this.at = data.kept ?? -1;
    this.say();
  }

  choose() {
    if (this.at < 0) return;
    if (this.data.kept !== undefined) this.data.kept = this.at;
    this.onChoose?.(this.at);
  }

  set(i) {
    if (!this.data || i === this.at) return;
    this.at = i;
    this.say();
    this.draw();
  }

  say() {
    if (!this.data.count) return;
    const text = this.data.describe(this.at);
    this.readout.textContent = text;
    this.canvas.setAttribute('aria-valuenow', String(Math.max(this.at, 0)));
    this.canvas.setAttribute('aria-valuetext', text);
  }

  draw() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height || !this.data?.count) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    const pen = this.canvas.getContext('2d');
    pen.scale(ratio, ratio);
    pen.font = FONT;
    this.data.paint(pen, width, height, this.at);
  }
}

const bar = (pen, x, y, width, height, style) => {
  pen.fillStyle = style;
  pen.beginPath();
  pen.roundRect(x, y, width, Math.max(height, 0), Math.min(3, width / 2, Math.max(height, 0) / 2));
  pen.fill();
};

const label = (pen, text, x, y, align = 'left', style = INK.faint) => {
  pen.fillStyle = style;
  pen.textAlign = align;
  pen.fillText(text, x, y);
};

function timing({ histogram, early, late, bias, spread, hits }) {
  const { bins, from, step } = histogram;
  const top = Math.max(...bins, 1);
  const half = bins.length / 2;
  return {
    count: hits ? bins.length : 0,
    locate: (x, width) => clamp(Math.floor((x / width) * bins.length), 0, bins.length - 1),
    describe: (i) => {
      if (i < 0) return `on average ${ms(bias)} ms ${side(bias)}, varying by ${ms(spread)} ms. ${early} early, ${late} late.`;
      const a = Math.round((from + i * step) * 1000);
      const b = Math.round((from + (i + 1) * step) * 1000);
      return i < half ? `${-b} to ${-a} ms early: ${plural(bins[i], 'note')}` : `${a} to ${b} ms late: ${plural(bins[i], 'note')}`;
    },
    paint: (pen, width, height, at) => {
      const floor = height - 22;
      const each = width / bins.length;
      bins.forEach((n, i) => {
        const tall = n ? Math.max((n / top) * (floor - 6), 3) : 1.5;
        const style = i === at ? INK.white : !n ? INK.line : i < half ? INK.frost : INK.lavender;
        bar(pen, i * each + 1, floor - tall, Math.max(each - 2, 1), tall, style);
      });
      pen.fillStyle = INK.soft;
      pen.fillRect(width / 2 - 0.5, 0, 1, floor);
      label(pen, 'early', 0, height - 5);
      label(pen, 'on the beat', width / 2, height - 5, 'center');
      label(pen, 'late', width, height - 5, 'right');
    },
  };
}

const SCALE = 44;

function through({ sections, curve, hardest }) {
  const start = sections[0]?.from ?? 0;
  const end = sections.at(-1)?.to ?? 1;
  const span = Math.max(end - start, 1e-6);
  const low = Math.min(0.8, Math.floor(Math.min(...curve.map((p) => p.accuracy), 1) * 10) / 10);
  return {
    count: sections.length,
    kept: hardest ?? 0,
    locate: (x, width) => {
      const time = start + (x / (width - SCALE)) * span;
      let i = sections.length - 1;
      while (i > 0 && time < sections[i].from) i -= 1;
      return i;
    },
    describe: (i) => {
      const part = sections[Math.max(i, 0)];
      const score = part.accuracy === null ? 'nothing played' : `${percent(part.accuracy)}, ${part.misses ? `${part.misses} missed` : 'nothing missed'}`;
      return `part ${Math.max(i, 0) + 1} of ${sections.length}, ${clockTime(Math.max(part.from, 0))} to ${clockTime(part.to)}: ${score}`;
    },
    paint: (pen, width, height, at) => {
      const floor = height - 22;
      // The scale stands clear of the line, to its right.
      const x = (time) => ((time - start) / span) * (width - SCALE);
      const y = (accuracy) => 8 + (1 - (accuracy - low) / (1 - low || 1)) * (floor - 16);
      const part = sections[at];
      if (part) {
        pen.fillStyle = 'rgba(184, 212, 245, 0.11)';
        pen.beginPath();
        pen.roundRect(x(part.from), 0, Math.max(x(part.to) - x(part.from), 4), floor, 8);
        pen.fill();
      }
      pen.fillStyle = INK.line;
      pen.fillRect(0, y(1), width - SCALE, 1);
      sections.forEach((s, i) => {
        bar(pen, x(s.from) + 1.5, floor - 1, Math.max(x(s.to) - x(s.from) - 3, 2), 3, i === at ? INK.white : i === hardest ? INK.lavender : INK.line);
      });
      pen.strokeStyle = INK.frost;
      pen.lineWidth = 2;
      pen.lineJoin = 'round';
      pen.beginPath();
      curve.forEach((p, i) => (i ? pen.lineTo(x(p.time), y(p.accuracy)) : pen.moveTo(x(p.time), y(p.accuracy))));
      pen.stroke();
      label(pen, '100%', width, y(1) + 5, 'right');
      label(pen, `${Math.round(low * 100)}%`, width, floor - 6, 'right');
      label(pen, clockTime(Math.max(start, 0)), 0, height - 4);
      label(pen, clockTime(end), width - SCALE, height - 4, 'right');
    },
  };
}

function byKey({ lanes, hands }, keys) {
  return {
    count: 4,
    locate: (x, width) => clamp(Math.floor((x / width) * 4), 0, 3),
    describe: (i) => {
      if (i < 0) {
        const hand = (name, part) => (part.accuracy === null ? '' : `${name} hand ${percent(part.accuracy)}`);
        return [hand('left', hands.left), hand('right', hands.right)].filter(Boolean).join(', ');
      }
      const lane = lanes[i];
      if (lane.accuracy === null) return `${LANE_NAMES[i]} key, ${keys[i]}: no notes`;
      return `${LANE_NAMES[i]} key, ${keys[i]}: ${percent(lane.accuracy)}, ${lane.misses} missed, ${ms(lane.bias)} ms ${side(lane.bias)}`;
    },
    paint: (pen, width, height, at) => {
      const floor = height - 22;
      const each = width / 4;
      const wide = Math.min(each - 14, 64);
      lanes.forEach((lane, i) => {
        const x = i * each + (each - wide) / 2;
        bar(pen, x, 16, wide, floor - 16, INK.line);
        const tall = (lane.accuracy ?? 0) * (floor - 16);
        bar(pen, x, floor - tall, wide, tall, i === at ? INK.white : i < 2 ? INK.frost : INK.lavender);
        label(pen, lane.accuracy === null ? '' : `${Math.round(lane.accuracy * 100)}%`, x + wide / 2, 11, 'center', INK.soft);
        label(pen, keys[i], x + wide / 2, height - 4, 'center');
      });
    },
  };
}

function combo({ combo: points, maxCombo: max }) {
  const start = points[0]?.time ?? 0;
  const span = Math.max((points.at(-1)?.time ?? 1) - start, 1e-6);
  const top = Math.max(max, 1);
  return {
    count: points.length,
    locate: (x, width) => {
      const time = start + (x / width) * span;
      let i = 0;
      while (i + 1 < points.length && points[i + 1].time <= time) i += 1;
      return i;
    },
    describe: (i) => (i < 0 ? `longest ${max}` : `at ${clockTime(Math.max(points[i].time, 0))}, combo ${points[i].combo}`),
    paint: (pen, width, height, at) => {
      const floor = height - 22;
      const x = (p) => ((p.time - start) / span) * width;
      const y = (p) => floor - (p.combo / top) * (floor - 10);
      pen.beginPath();
      pen.moveTo(0, floor);
      for (const p of points) pen.lineTo(x(p), y(p));
      pen.lineTo(width, floor);
      pen.fillStyle = 'rgba(180, 218, 204, 0.13)';
      pen.fill();
      pen.beginPath();
      points.forEach((p, i) => (i ? pen.lineTo(x(p), y(p)) : pen.moveTo(x(p), y(p))));
      pen.strokeStyle = INK.mint;
      pen.lineWidth = 2;
      pen.stroke();
      const here = points[at];
      if (here) {
        pen.fillStyle = INK.white;
        pen.fillRect(x(here) - 0.5, 0, 1, floor);
        pen.beginPath();
        pen.arc(x(here), y(here), 4, 0, Math.PI * 2);
        pen.fill();
      }
      label(pen, clockTime(Math.max(start, 0)), 0, height - 4);
      label(pen, clockTime(start + span), width, height - 4, 'right');
    },
  };
}

function attempts(past) {
  const low = Math.max(0, Math.floor((Math.min(...past.map((a) => a.accuracy), 1) - 0.05) * 20) / 20);
  const each = (width) => Math.min(width / Math.max(past.length, 1), 56);
  return {
    count: past.length,
    locate: (x, width) => clamp(Math.floor(x / each(width)), 0, past.length - 1),
    describe: (i) => {
      if (i < 0) return past.length === 1 ? 'your first attempt here' : `your last ${past.length} attempts`;
      const a = past[i];
      const when = new Date(a.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }).toLowerCase();
      return `${i === past.length - 1 ? 'the latest' : when}: ${percent(a.accuracy)}, ${grouped(a.score)}, ${a.fell ? 'the light went out' : `rank ${a.rank}`}`;
    },
    paint: (pen, width, height, at) => {
      const floor = height - 22;
      const step = each(width);
      past.forEach((a, i) => {
        const tall = Math.max(((a.accuracy - low) / (1 - low || 1)) * (floor - 6), 3);
        const latest = i === past.length - 1;
        bar(pen, i * step + 4, floor - tall, Math.max(step - 8, 3), tall, i === at ? INK.white : latest ? INK.mint : 'rgba(184, 212, 245, 0.45)');
      });
      pen.fillStyle = INK.line;
      pen.fillRect(0, floor, width, 1);
      label(pen, `from ${Math.round(low * 100)}%`, 0, height - 4);
      label(pen, 'latest at the right', width, height - 4, 'right');
    },
  };
}

// How this attempt compares with the last one and with the best before it.
function compared({ summary, previous, had }) {
  const lines = [];
  if (previous) {
    const points = Math.round((summary.accuracy - previous.accuracy) * 1000) / 10;
    const longer = summary.maxCombo - previous.maxCombo;
    const accuracy = points ? `accuracy ${points > 0 ? 'up' : 'down'} ${Math.abs(points).toFixed(1)} points` : 'the same accuracy';
    const run = longer ? `, longest combo ${Math.abs(longer)} ${longer > 0 ? 'longer' : 'shorter'}` : '';
    lines.push(`against your last attempt: ${accuracy}${run}.`);
  }
  if (had) {
    const gap = summary.score - had.score;
    lines.push(gap > 0 ? `${grouped(gap)} points above your best before this.` : gap < 0 ? `your best is still ${grouped(-gap)} points ahead.` : 'level with your best, to the point.');
  }
  return lines.join(' ') || 'no earlier attempt to compare with yet.';
}

// new Results(shell, { onAgain, onLibrary, onMenu, onCorrect })
export class Results {
  constructor(shell, { onAgain, onLibrary, onMenu, onCorrect }) {
    Object.assign(this, { shell, onCorrect });
    this.choice = { kind: 'ring', layout: 'poster' };
    this.fixed = new WeakSet();

    this.song = h('h2.r-song');
    this.level = h('p.r-level');
    this.score = h('p.r-score');
    this.flag = h('p.r-flag');
    this.note = h('p.r-note');
    this.accuracy = h('dd');
    this.combo = h('dd');
    this.counts = ['perfect', 'great', 'good', 'miss'].map((name) => ({ name, value: h('dd') }));
    this.stats = h('div.r-stats',
      h('dl.r-main', h('div', h('dt', 'accuracy'), this.accuracy), h('div', h('dt', 'longest combo'), this.combo)),
      h('dl.r-counts', this.counts.map(({ name, value }) => h('div', { 'data-grade': name }, h('dt', name), value))));
    this.pieces = h('ol.r-pieces');
    this.advice = h('p.r-advice');
    this.tip = h('p.r-tip');
    this.rank = h('p.r-rank');

    this.again = h('button.pill.primary', { type: 'button', onclick: onAgain }, h('span.pill-label', 'play again'));
    const more = (text, onclick, extra = '') => h(`button.quiet${extra}`, { type: 'button', onclick }, text);
    this.lookButton = more('closer look', () => this.openCloser());
    this.artButton = more('artwork', () => this.openArt());
    this.watchButton = more('watch it back', () => this.shell.watch(this.outcome.replay));
    this.duelButton = more('challenge a friend', () => this.shell.challenge(this.outcome.replay));
    this.clipButton = more('save a clip', () => this.shell.clip(this.outcome));
    this.saveButton = more('save image', () => this.save());

    this.body = h('div.r-body',
      h('div.r-head', this.song, this.level),
      h('div.r-total', this.score, this.flag),
      this.note, this.stats, this.pieces, this.advice, this.tip,
      h('div.r-actions', this.again, more('choose another', onLibrary)),
      h('div.r-more', this.lookButton, this.artButton, this.watchButton, this.duelButton, this.clipButton, this.saveButton));

    this.node = h('section.screen.results', { 'aria-label': 'Results' },
      h('button.wordmark', { type: 'button', onclick: onMenu, 'aria-label': 'Return to menu' }, 'cadence.'),
      this.body, this.rank);

    this.correct = h('button.inline', {
      type: 'button',
      onclick: () => {
        this.onCorrect(this.drift);
        this.fixed.add(this.outcome);
        this.tip.textContent = 'corrected. your next performance will line up.';
        this.again.focus({ focusVisible: false });
      },
    }, 'correct it');

    this.buildCloser();
    this.buildArt();
  }

  // A sheet over the results, closed by its own button or Escape.
  sheet(name, title, ...children) {
    const sub = h('p.sheet-sub');
    const close = h('button.quiet.sheet-close', { type: 'button' }, 'close');
    const node = h(`dialog.sheet.${name}`, { 'aria-label': title },
      h('div.sheet-body', h('header', h('div', h('h2', title), sub), close), ...children));
    close.addEventListener('click', () => {
      this.shell.sound('back', { level: 0.25 });
      node.close();
    });
    node.sub = sub;
    this.node.append(node);
    return node;
  }

  buildCloser() {
    const sound = this.shell.sound;
    this.plots = {
      through: new Plot('through', 'through the piece', { sound, onChoose: (i) => this.offerPart(i) }),
      timing: new Plot('timing', 'timing', { sound }),
      keys: new Plot('keys', 'by key', { sound }),
      combo: new Plot('combo', 'combo', { sound }),
      attempts: new Plot('attempts', 'your attempts', { sound }),
    };
    this.part = 0;
    this.practise = h('button.quiet.practise', { type: 'button', onclick: () => this.practisePart(this.part) });
    this.plots.through.node.append(this.practise);
    this.compare = h('p.compare');
    this.closer = this.sheet('closer', 'closer look', this.compare, h('div.plots', Object.values(this.plots).map((p) => p.node)));
    new ResizeObserver(() => this.closer.open && this.drawPlots()).observe(this.closer);
  }

  buildArt() {
    this.canvas = h('canvas.art-canvas', { role: 'img' });
    const radios = (label, items, key) => {
      const buttons = items.map(([id, name]) => h('button.option', { type: 'button', role: 'radio', onclick: (e) => this.pick(key, id, e.detail > 0) }, name));
      const group = h(`div.art-options.art-${key}`, { role: 'radiogroup', 'aria-label': label }, buttons);
      group.addEventListener('keydown', (e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = (buttons.indexOf(e.target) + step + buttons.length) % buttons.length;
        buttons[next].focus();
        this.pick(key, items[next][0], false);
      });
      group.sync = () => items.forEach(([id], i) => {
        const on = id === this.choice[key];
        buttons[i].setAttribute('aria-checked', String(on));
        buttons[i].tabIndex = on ? 0 : -1;
      });
      return group;
    };
    this.kinds = radios('Picture', POSTERS, 'kind');
    this.layouts = radios('Shape', Object.entries(LAYOUTS).map(([id, l]) => [id, l.name]), 'layout');
    this.kindLine = h('p.art-line');
    this.download = h('button.pill.primary', { type: 'button', onclick: () => this.save(this.download) }, h('span.pill-label', 'download'));
    this.shareButton = h('button.quiet', { type: 'button', onclick: () => this.shareArt() }, 'share');
    this.buildButton = h('button.quiet', { type: 'button', onclick: () => this.build(true) }, 'watch it build');
    this.art = this.sheet('art', 'your artwork',
      h('div.art-frame', this.canvas),
      h('div.art-side', this.kinds, this.kindLine, this.layouts,
        h('div.art-actions', this.download, this.shareButton, this.buildButton)));
    this.art.addEventListener('close', () => cancelAnimationFrame(this.building));
  }

  show(outcome, again = false) {
    this.outcome = outcome;
    this.closeSheets();
    const { info: song, level, summary, mode, run, best: isBest, had, runBest, gains } = outcome;
    const calm = Boolean(mode.calm);
    const totals = run?.totals ?? summary;
    this.node.classList.toggle('calm', calm);
    this.node.classList.toggle('run', Boolean(run));

    this.song.textContent = run ? run.set?.name ?? 'endless' : song.title;
    const way = mode.id === 'standard' || run ? '' : `, ${mode.name}`;
    this.level.textContent = run ? `${mode.name} on ${level}` : `${song.composer}, ${level}${way}`;

    let flag = '';
    if (!calm) {
      if (run) flag = runBest ? `your best ${run.set ? 'run of this set' : 'endless run'}` : '';
      else if (summary.fell) flag = '';
      else if (summary.fullCombo) flag = 'every note, unbroken';
      else if (isBest && had) flag = 'your best yet';
    }
    this.flag.textContent = flag;
    this.flag.classList.toggle('moment', Boolean(flag) && !again);

    const mastery = gains?.mastery;
    const grown = !calm && !run && mastery && mastery.to > mastery.from ? `this piece is now ${MASTERY[mastery.to].name}.` : '';
    this.note.textContent = [tale(outcome), grown].filter(Boolean).join(' ');

    this.accuracy.textContent = percent(totals.accuracy);
    this.combo.textContent = run ? String(totals.maxCombo) : `${totals.maxCombo} of ${totals.total}`;
    this.counts.forEach(({ name, value }) => { value.textContent = totals.counts[name]; });
    this.stats.hidden = calm;

    this.pieces.replaceChildren(...(run && !calm ? run.pieces.map((piece) => h('li',
      h('span', this.shell.entry(piece.song)?.title ?? piece.song), h('span', grouped(piece.summary.score)))) : []));

    this.offerAdvice(outcome);

    const rank = calm || summary.fell || (run && !run.pieces.length) ? '' : run ? rankFor(totals.accuracy) : summary.rank;
    this.rank.textContent = rank;
    if (rank) this.rank.setAttribute('aria-label', `Rank ${rank}`);
    else this.rank.removeAttribute('aria-label');
    this.rank.classList.remove('reveal');
    if (rank && !again) {
      // Start the reveal over even when the last results are still in the page.
      void this.rank.offsetWidth;
      this.rank.classList.add('reveal');
    }

    this.offerActions(outcome);
    this.score.hidden = calm;
    if (calm) {
      cancelAnimationFrame(this.ticker);
      this.score.textContent = '';
    } else this.countUp(totals.score, again);
    // Focusing 'play again' afterwards must not leave a short screen scrolled past the title.
    requestAnimationFrame(() => { this.body.scrollTop = 0; });
  }

  offerAdvice(outcome) {
    const { summary, mode, run, insight } = outcome;
    this.tip.replaceChildren();
    this.advice.replaceChildren();
    if (mode.calm || run) return;
    const drift = Math.round(summary.meanOffset * 1000);
    this.drift = drift;
    const offered = Math.abs(drift) >= 12 && summary.counts.miss < summary.total / 2;
    if (this.fixed.has(outcome)) this.tip.textContent = 'corrected. your next performance will line up.';
    else if (offered) this.tip.append(`you play about ${Math.abs(drift)} ms ${drift > 0 ? 'late' : 'early'}. `, this.correct);
    const advice = advise(outcome, offered);
    if (!advice) return;
    this.advice.append(`${advice.text.replace(/\.$/, '')}. `);
    if (advice.kind === 'section' && insight) {
      this.advice.append(h('button.inline', { type: 'button', onclick: () => this.practisePart(advice.section) }, 'practise it'));
    }
  }

  offerActions(outcome) {
    const { replay, mode, run, summary, category, insight, events } = outcome;
    const single = Boolean(replay) && !run;
    this.lookButton.hidden = mode.calm || !insight || !events.length;
    this.artButton.hidden = !events.length || Boolean(run);
    this.watchButton.hidden = !single;
    this.duelButton.hidden = !single || !category || Boolean(summary.fell);
    this.clipButton.hidden = !single || !this.shell.clip || Boolean(summary.fell) || mode.id === 'practice';
    // A marathon goes again from its first piece; an endless run simply starts afresh.
    this.again.firstChild.textContent = run ? (run.set ? 'play the set again' : 'begin again') : 'play again';
  }

  countUp(value, instant = false) {
    cancelAnimationFrame(this.ticker);
    this.score.setAttribute('aria-label', grouped(value));
    if (instant || reducedMotion()) {
      this.score.textContent = grouped(value);
      return;
    }
    const began = performance.now() + 350;
    const step = (now) => {
      const t = clamp((now - began) / 1300, 0, 1);
      this.score.textContent = grouped(value * (1 - (1 - t) ** 4));
      if (t < 1) this.ticker = requestAnimationFrame(step);
    };
    step(performance.now());
  }

  openCloser() {
    const { info, level, insight, category, run, summary } = this.outcome;
    const past = history(this.shell.store, info, level).filter((a) => a.category === (category ?? 'standard'));
    const keys = this.shell.store.settings.keys.map(keyName);
    this.closer.sub.textContent = run ? `${info.title}, the last piece of the run` : `${info.title}, ${level}`;
    this.compare.textContent = run ? '' : compared(this.outcome);
    this.plots.through.load(through(insight));
    this.plots.timing.load(timing(insight));
    this.plots.keys.load(byKey(insight, keys));
    this.plots.combo.load(combo(insight));
    this.plots.attempts.load(attempts(category && !run && !summary.fell ? past : []));
    this.offerPart(insight.hardest ?? 0);
    this.shell.sound('silk', { level: 0.2 });
    this.closer.showModal();
    this.closer.scrollTop = 0;
    this.drawPlots();
    this.closer.querySelector('.sheet-close').focus({ focusVisible: false });
  }

  drawPlots() {
    for (const plot of Object.values(this.plots)) plot.draw();
  }

  offerPart(i) {
    const part = this.outcome.insight?.sections[i];
    this.part = i;
    this.practise.hidden = !part;
    if (part) this.practise.textContent = `practise part ${i + 1}`;
  }

  practisePart(i) {
    const { info, level, insight } = this.outcome;
    const part = insight.sections[i];
    if (!part) return;
    this.closeSheets();
    this.shell.play(info, level, { mode: 'practice', practice: { from: Math.max(part.from, 0), to: part.to, rate: 1 } });
  }

  openArt() {
    const { info, level } = this.outcome;
    this.art.sub.textContent = this.outcome.mode.calm ? info.title : `${info.title}, ${level}. accurate touches build it, misses leave gaps.`;
    if (this.choice.kind === 'ring') this.choice.kind = 'constellation';
    this.kinds.sync();
    this.layouts.sync();
    this.shell.sound('silk', { level: 0.2 });
    this.art.showModal();
    this.art.querySelector('.art-options [aria-checked="true"]').focus({ focusVisible: false });
    this.build(true);
  }

  pick(key, id, pointed) {
    if (this.choice[key] === id) return;
    this.choice = { ...this.choice, [key]: id };
    this.kinds.sync();
    this.layouts.sync();
    this.shell.sound(pointed ? 'tick' : 'notch', { level: pointed ? 0.3 : 0.15 });
    this.build(pointed && key === 'kind');
  }

  // Draws the preview; with `animate` it grows as the piece was played.
  build(animate) {
    cancelAnimationFrame(this.building);
    const { kind, layout } = this.choice;
    const [, name, line] = POSTERS.find(([id]) => id === kind);
    const spec = LAYOUTS[layout];
    this.kindLine.textContent = line;
    this.canvas.setAttribute('aria-label', `Preview of your ${name}, ${spec.name} shape`);
    const frame = this.canvas.parentNode.getBoundingClientRect();
    const fit = Math.min((frame.width - 2) / spec.width, (frame.height - 2) / spec.height) || 0.1;
    this.canvas.style.width = `${Math.floor(spec.width * fit)}px`;
    this.canvas.style.height = `${Math.floor(spec.height * fit)}px`;
    const scale = Math.min(fit * Math.min(window.devicePixelRatio || 1, 2), 0.5);
    const growing = animate && kind !== 'ring' && !reducedMotion();
    const picture = compose(this.canvas, { stage: this.shell.stage, outcome: this.outcome, kind, layout, scale, progress: growing ? 0 : 1 });
    this.buildButton.hidden = kind === 'ring';
    if (!growing) return;
    let began = null;
    const step = (now) => {
      began ??= now;
      const p = clamp((now - began) / BUILD_MS, 0, 1);
      picture.to(p);
      if (p < 1 && this.art.open) this.building = requestAnimationFrame(step);
    };
    this.building = requestAnimationFrame(step);
  }

  async save(button = null) {
    if (this.saving) return;
    this.saving = true;
    const words = button?.firstChild;
    if (words) words.textContent = 'drawing';
    // The ring poster is what the results screen itself saves; the artwork sheet saves its own.
    const choice = button ? this.choice : { kind: 'ring', layout: 'poster' };
    try {
      await new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); });
      await exportImage(this.shell.stage, this.outcome, { ...choice, save: this.shell.download });
      this.shell.say('Picture saved');
    } catch (error) {
      console.error(error);
      this.shell.notice({ title: 'the picture could not be made', line: 'your performance is untouched' });
    }
    if (words) words.textContent = 'download';
    this.saving = false;
  }

  async shareArt() {
    if (this.saving) return;
    this.saving = true;
    const { kind, layout } = this.choice;
    try {
      const blob = await imageOf(this.shell.stage, this.outcome, { kind, layout });
      const file = new File([blob], fileName(this.outcome, kind, layout), { type: 'image/png' });
      const what = await this.shell.share({ files: [file], title: 'cadence.', text: this.outcome.info.title });
      if (what === 'saved') this.shell.notice({ title: 'picture saved', line: 'attach it wherever you like' });
    } catch (error) {
      console.error(error);
      this.shell.notice({ title: 'the picture could not be shared', line: 'try downloading it instead' });
    }
    this.saving = false;
  }

  closeSheets() {
    for (const sheet of [this.closer, this.art]) if (sheet?.open) sheet.close();
  }

  hide() {
    this.closeSheets();
    cancelAnimationFrame(this.ticker);
  }

  place(stage) {
    const { x, y, radius } = stage.portrait;
    this.rank.style.left = `${x.target}px`;
    this.rank.style.top = `${y.target}px`;
    this.rank.style.fontSize = `${radius.target * 0.52}px`;
    // On an upright phone the words start below the portrait.
    this.node.style.setProperty('--under-ring', `${Math.round(y.target + radius.target * 1.04)}px`);
  }
}
