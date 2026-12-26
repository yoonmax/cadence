// Turns a performance into a picture to keep: the finished ring as it always was, or one of
// the drawn artworks, set with its title in one of four shapes.

import { grouped, percent } from './dom.js';
import { download } from '../share.js';
import { KINDS, inks, paintNight, painter } from '../render/artwork.js';
import { rankFor } from '../game/score.js';

export const POSTERS = [['ring', 'ring', 'the piece as its portrait, lit by what you played'], ...KINDS];

// art: the square the picture sits in. type: the left edge, the title's baseline and sizes.
export const LAYOUTS = {
  poster: { name: 'poster', width: 3000, height: 3750, art: [120, 90, 2760], type: { x: 200, y: 3150, size: 164, max: 2600, mark: [2800, 3548] } },
  square: { name: 'square', width: 3000, height: 3000, art: [390, 40, 2220], type: { x: 170, y: 2500, size: 132, max: 2650, mark: [2830, 2842] } },
  story: { name: 'story', width: 2160, height: 3840, art: [0, 560, 2160], type: { x: 160, y: 3060, size: 140, max: 1840, mark: [2000, 3650] } },
  wide: { name: 'wide', width: 3840, height: 2160, art: [1720, 70, 2020], type: { x: 220, y: 880, size: 156, max: 1500, mark: [220, 1940], markLeft: true } },
};

const FACE = '"Outfit Variable", system-ui, sans-serif';
const PAPER = (alpha) => `rgba(237, 243, 250, ${alpha})`;

const dateOf = (at) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase() : '');

// Words for the foot of the poster. A calm mode shows no numbers, here as on the screen.
export function caption({ info, level, summary, mode, run, replay }) {
  const title = run ? run.set?.name ?? 'endless' : info.title;
  const by = run ? `${run.pieces.length} pieces on ${level}` : info.composer;
  if (mode?.calm) return { title, by, score: '', line: `played in ${mode.name}`, date: dateOf(replay?.date) };
  const totals = run?.totals ?? summary;
  const way = mode && !['standard', 'marathon', 'endless'].includes(mode.id) ? ` in ${mode.name}` : '';
  return {
    title,
    by,
    score: grouped(totals.score),
    line: `${percent(totals.accuracy)} accuracy on ${level}${way}, rank ${run ? rankFor(totals.accuracy) : totals.rank}`,
    date: dateOf(replay?.date),
  };
}

function setType(pen, spec, words, ink) {
  const { x, y, size, max, mark } = spec.type;
  const style = (px, weight, tight) => {
    pen.font = `${weight} ${px}px ${FACE}`;
    if ('letterSpacing' in pen) pen.letterSpacing = `${(px * tight).toFixed(1)}px`;
  };
  const write = (value, px, py, weight, alpha, { tight = 0, at = x, align = 'left' } = {}) => {
    style(px, weight, tight);
    pen.textAlign = align;
    pen.fillStyle = PAPER(alpha);
    pen.fillText(value, at, py);
  };
  pen.textBaseline = 'alphabetic';
  let px = size;
  const fits = (value) => {
    style(px, 500, -0.025);
    return pen.measureText(value).width <= max;
  };
  while (!fits(words.title) && px > size * 0.56) px -= 4;
  let { title } = words;
  while (title.length > 4 && !fits(title)) title = `${title.slice(0, -2).trimEnd()}…`;
  write(title, px, y, 500, 1, { tight: -0.025 });
  write(words.by, size * 0.44, y + size * 0.76, 400, 0.72);
  pen.fillStyle = ink(0.2, 0.9);
  pen.fillRect(x, y + size * 1.12, size * 0.9, Math.max(3, size * 0.028));
  if (words.score) write(words.score, size * 0.74, y + size * 2.06, 500, 0.96, { tight: -0.01 });
  write(words.line, size * 0.36, y + size * (words.score ? 2.66 : 1.9), 400, 0.82);
  if (words.date) write(words.date, size * 0.3, y + size * (words.score ? 3.14 : 2.4), 400, 0.55);
  write('cadence.', size * 0.52, mark[1], 600, 0.7, { tight: -0.02, at: mark[0], align: spec.type.markLeft ? 'left' : 'right' });
  if ('letterSpacing' in pen) pen.letterSpacing = '0px';
}

// The ring is drawn by the game's own renderer, borrowed for one frame at the poster's size.
function paintRing(pen, stage, outcome, width, height, [ax, ay, size]) {
  const { renderer, portrait } = stage;
  const was = { width: renderer.width, height: renderer.height, ratio: renderer.ratio };
  const x = ax + size / 2;
  const y = ay + size / 2;
  const radius = size * 0.34;
  const ring = {
    x, y, radius, alpha: 1, full: 0, reveal: 1.1, swell: 0, turn: 0, time: stage.time,
    tintA: stage.tintA, tintB: stage.tintB, strands: 30, weight: 1.6 * Math.max(1, radius / 430),
  };
  renderer.resize(width, height, 1);
  stage.paintSky(width, height, [x, y]);
  renderer.drawRing(ring);
  // Copy before the frame ends: the drawing buffer is not preserved.
  pen.drawImage(renderer.canvas, 0, 0, width, height);
  renderer.resize(was.width, was.height, was.ratio);
  stage.backdrop.resize();
  stage.frame(0, 0);
  portrait.renderer.ringDirty = true;
  const rank = outcome.run ? rankFor(outcome.run.totals.accuracy) : outcome.summary.rank;
  if (outcome.mode?.calm) return;
  pen.textAlign = 'center';
  pen.textBaseline = 'alphabetic';
  pen.fillStyle = PAPER(1);
  pen.font = `400 ${radius * 0.46}px ${FACE}`;
  pen.fillText(rank, x, y + radius * 0.16);
}

// Sets the whole poster on `canvas` at `scale` of its print size. Returns `to(progress)` so an
// artwork can be watched being built; the ring arrives whole.
export function compose(canvas, { stage, outcome, kind = 'ring', layout = 'poster', scale = 1, progress = 1 }) {
  const spec = LAYOUTS[layout] ?? LAYOUTS.poster;
  const width = Math.round(spec.width * scale);
  const height = Math.round(spec.height * scale);
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  const look = stage?.look;
  const song = outcome.song ?? outcome.data ?? outcome.info;
  const ink = inks(song.palette ? song : outcome.info, look);
  const words = caption(outcome);
  const k = width / spec.width;
  let art = null;
  if (kind === 'ring') {
    paintRing(pen, stage, outcome, width, height, spec.art.map((v) => v * k));
    pen.setTransform(k, 0, 0, k, 0, 0);
    // Night under the words, whatever environment is behind the ring.
    const [x0, y0, x1, y1] = spec.type.markLeft ? [0, 0, spec.width * 0.55, 0] : [0, spec.height, 0, spec.type.y - spec.type.size * 3];
    const shade = pen.createLinearGradient(x0, y0, x1, y1);
    shade.addColorStop(0, 'rgba(11, 17, 29, 0.88)');
    shade.addColorStop(0.6, 'rgba(11, 17, 29, 0.6)');
    shade.addColorStop(1, 'rgba(11, 17, 29, 0)');
    pen.fillStyle = shade;
    pen.fillRect(0, 0, spec.width, spec.height);
  } else {
    pen.setTransform(k, 0, 0, k, 0, 0);
    paintNight(pen, spec.width, spec.height, ink);
    const [x, y, size] = spec.art;
    const drawing = painter(pen, { kind, events: outcome.events, song, look, width: size, height: size, backdrop: false });
    art = {
      to(p) {
        pen.save();
        pen.translate(x, y);
        drawing.to(p);
        pen.restore();
      },
    };
    art.to(progress);
  }
  setType(pen, spec, words, ink);
  return { to: art ? art.to : () => {}, animated: Boolean(art) };
}

export async function imageOf(stage, outcome, { kind = 'ring', layout = 'poster', scale = 1 } = {}) {
  await document.fonts.load(`500 100px ${FACE}`).catch(() => {});
  const canvas = document.createElement('canvas');
  compose(canvas, { stage, outcome, kind, layout, scale });
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  // Give the memory back at once: a print-sized canvas is large.
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('the picture could not be made');
  return blob;
}

export const fileName = ({ info, level }, kind = 'ring', layout = 'poster') => {
  const extra = kind === 'ring' && layout === 'poster' ? '' : `-${kind}-${layout}`;
  return `cadence-${info.id}-${level}${extra}.png`;
};

export async function exportImage(stage, outcome, { kind = 'ring', layout = 'poster', save = download } = {}) {
  let blob;
  try {
    blob = await imageOf(stage, outcome, { kind, layout });
  } catch {
    // A phone may refuse a canvas this large; half the size still prints well.
    blob = await imageOf(stage, outcome, { kind, layout, scale: 0.5 });
  }
  save(blob, fileName(outcome, kind, layout));
}
