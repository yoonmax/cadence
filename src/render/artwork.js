// A performance drawn as a picture. Everything comes from the judged events and the song, so
// the same replay always gives the same picture. Accurate touches build it; misses leave gaps.
//
// Each kind is a list of steps in the order the song was played. All of them add light, so
// drawing the picture a little at a time ends with the very same pixels as drawing it at once.

import { seeded } from '../game/runs.js';
import { PALETTES } from '../look/registry.js';

export const KINDS = [
  ['constellation', 'constellation', 'every note a star, joined while you kept hold of the tune'],
  ['tree', 'luminous tree', 'a bough for each stretch of the song, a blossom for each touch'],
  ['sculpture', 'sculpture', 'the piece turned on a wheel of light'],
  ['galaxy', 'galaxy', 'four arms, one for each key'],
  ['ribbon', 'ribbon', 'one long fold of silk'],
  ['curve', 'curve', 'a harmonograph that your timing turns'],
];

const TURN = Math.PI * 2;
const QUALITY = { perfect: 1, great: 0.68, good: 0.42, miss: 0 };
const LANE_TURN = [-1.15, -0.45, 0.45, 1.15];
const NIGHT = '#0b111d';
const FALLBACK = ['#B8D4F5', '#C8B8EF'];

const clamp = (value, low = 0, high = 1) => Math.min(Math.max(value, low), high);
const mix = (a, b, t) => a + (b - a) * t;

function hash(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  return value >>> 0;
}

const rgb = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));

// The piece's two colours, a little deeper than on screen because light added to light pales.
export function inks(song, look) {
  const chosen = PALETTES.find((p) => p.id === look?.palette)?.colors ?? song?.palette ?? FALLBACK;
  const [a, b] = chosen.map((color) => {
    const channels = rgb(color);
    const grey = (channels[0] + channels[1] + channels[2]) / 3;
    return channels.map((c) => clamp(grey + (c - grey) * 1.45, 0, 255));
  });
  return (t, alpha, lift = 0) => {
    const [r, g, bl] = [0, 1, 2].map((i) => Math.round(mix(mix(a[i], b[i], clamp(t)), 255, lift)));
    return `rgba(${r}, ${g}, ${bl}, ${clamp(alpha).toFixed(3)})`;
  };
}

// One line per judged note, in song order, with what was done to it.
export function perform(events, song) {
  const notes = new Map();
  let slips = 0;
  for (const event of events ?? []) {
    if (event.type === 'hit') {
      notes.set(event.index, { index: event.index, note: event.note, grade: event.grade, delta: event.delta, held: event.note.duration ? 0 : 1 });
    } else if (event.type === 'miss') {
      notes.set(event.index, { index: event.index, note: event.note, grade: 'miss', delta: 0, held: 0 });
    } else if (event.type === 'holdEnd') {
      const taken = notes.get(event.index);
      if (taken) taken.held = event.held;
    } else if (event.type === 'stray' && event.slip) slips += 1;
  }
  const melody = song?.melody ?? [];
  const heard = melody.map((m) => m.midi).filter(Number.isFinite).sort((x, y) => x - y);
  const low = heard[Math.floor(heard.length * 0.03)] ?? 0;
  const high = heard[Math.floor(heard.length * 0.97)] ?? 0;
  const seed = hash(song?.id ?? 'cadence');
  const phrases = song?.phrases ?? [];
  const rows = [...notes.values()].sort((x, y) => x.note.time - y.note.time || x.index - y.index);
  const end = Math.max(song?.duration ?? 0, rows.at(-1)?.note.time ?? 0, 1);
  for (const row of rows) {
    const { note } = row;
    const midi = melody[note.tones?.[0]]?.midi;
    // A recording has onsets but no tune to speak of: the lane stands in for pitch there.
    row.pitch = high - low >= 3 && Number.isFinite(midi)
      ? clamp((midi - low) / (high - low))
      : clamp((note.lane + 0.5) / 4 + (seeded(seed + row.index)() - 0.5) * 0.22);
    row.q = QUALITY[row.grade] ?? 0;
    row.t = clamp(note.time / end);
    row.hit = row.grade !== 'miss';
    let phrase = 0;
    while (phrase + 1 < phrases.length && note.time >= phrases[phrase + 1]) phrase += 1;
    row.phrase = phrase;
  }
  // Busy charts draw each touch more lightly, so that hard does not burn out to white.
  const weight = clamp(Math.sqrt(190 / Math.max(rows.length, 1)), 0.55, 1.25);
  return { rows, slips, end, seed, phrases, weight };
}

function glow(ctx, x, y, radius, ink, t, alpha) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, ink(t, alpha, 0.25));
  light.addColorStop(0.35, ink(t, alpha * 0.3));
  light.addColorStop(1, ink(t, 0));
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function dot(ctx, x, y, radius, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TURN);
  ctx.fill();
}

function stroke(ctx, points, style, width) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.stroke();
}

function dust(ctx, seed, ink, count, reach, squash = 1) {
  const random = seeded(seed);
  for (let i = 0; i < count; i += 1) {
    const a = random() * TURN;
    const r = Math.sqrt(random()) * reach;
    const size = 0.5 + random() * random() * 1.8;
    ctx.fillStyle = ink(random(), 0.05 + random() * 0.24, 0.3);
    ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r * squash, size, size);
  }
}

// Time runs clockwise from twelve o'clock and pitch reaches outward.
function constellation({ rows, seed, phrases, end, weight }, ink) {
  const angle = (t) => -Math.PI / 2 + t * TURN * 0.972;
  const places = rows.map((row) => {
    const random = seeded(seed ^ Math.imul(row.index + 1, 0x9e3779b1));
    const a = angle(row.t);
    const r = 170 + row.pitch * 245 + (row.note.lane - 1.5) * 17 + clamp(row.delta, -0.15, 0.15) * 340 + (random() - 0.5) * 20;
    return { a, r, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  const byIndex = new Map(rows.map((row, i) => [row.index, i]));
  const under = (ctx) => {
    dust(ctx, seed + 7, ink, 900, 492);
    ctx.lineWidth = 0.9;
    for (const [r, alpha] of [[140, 0.1], [300, 0.055], [452, 0.11]]) {
      ctx.strokeStyle = ink(0.5, alpha);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TURN);
      ctx.stroke();
    }
    for (const start of phrases.length ? phrases : [0]) {
      const a = angle(start / end);
      stroke(ctx, [[Math.cos(a) * 444, Math.sin(a) * 444], [Math.cos(a) * 466, Math.sin(a) * 466]], ink(start / end, 0.45, 0.2), 1.2);
    }
  };
  const steps = rows.map((row, i) => ({
    t: row.t,
    draw: (ctx) => {
      const { x, y, a, r } = places[i];
      const { q, t, note } = row;
      if (!row.hit) {
        ctx.strokeStyle = ink(t, 0.22);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, TURN);
        ctx.stroke();
        return;
      }
      stroke(ctx, [[Math.cos(a) * 141, Math.sin(a) * 141], [x, y]], ink(t, 0.05 * q * weight), 0.8);
      const last = rows[i - 1];
      if (last?.hit && last.phrase === row.phrase && note.time - last.note.time < 3) {
        stroke(ctx, [[places[i - 1].x, places[i - 1].y], [x, y]], ink(t, (0.2 + 0.34 * Math.min(q, last.q)) * weight, 0.2), 1.15);
      }
      const other = byIndex.get(note.partner);
      if (other !== undefined && other < i && rows[other].hit) stroke(ctx, [[places[other].x, places[other].y], [x, y]], ink(t, 0.6, 0.45), 1.7);
      if (note.duration && row.held > 0.1) {
        const to = angle(clamp((note.time + note.duration * row.held) / end));
        ctx.strokeStyle = ink(t, 0.6, 0.15);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, r, a, to);
        ctx.stroke();
        dot(ctx, Math.cos(to) * r, Math.sin(to) * r, 2.2, ink(t, 0.8, 0.5));
      }
      glow(ctx, x, y, 9 + 22 * q, ink, t, 0.5 * q * weight + 0.05);
      dot(ctx, x, y, 1.5 + 2.5 * q, ink(t, 0.45 + 0.5 * q, 0.6));
      if (row.grade === 'perfect') {
        const arm = 9 + 11 * weight;
        stroke(ctx, [[x - arm, y], [x + arm, y]], ink(t, 0.36, 0.55), 0.8);
        stroke(ctx, [[x, y - arm], [x, y + arm]], ink(t, 0.36, 0.55), 0.8);
      }
    },
  }));
  return { under, steps };
}

const bez = (a, b, c, u) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;

// The trunk rises with the song, and each stretch of it puts out a bough.
function tree({ rows, seed, weight }, ink) {
  const count = 11;
  const random = seeded(seed + 3);
  const sway = random() * TURN;
  const trunkX = (y) => 20 * Math.sin((430 - y) / 190 + sway) - 20 * Math.sin(sway);
  const boughs = Array.from({ length: count }, (_, k) => {
    const h = k / (count - 1);
    const side = k % 2 ? 1 : -1;
    const top = k === count - 1;
    const y = 292 - h * 462;
    const rise = top ? 1.42 : 0.12 + 1.02 * h ** 1.3 + (random() - 0.5) * 0.18;
    const length = (top ? 190 : 372 - 165 * h) * (0.9 + random() * 0.18);
    const from = [trunkX(y), y];
    const bend = [from[0] + side * Math.cos(rise * 0.35) * length * 0.55, y - Math.sin(rise * 0.35) * length * 0.45];
    const to = [from[0] + side * Math.cos(rise) * length, y - Math.sin(rise) * length - 46];
    return { h, side, from, bend, to, rows: [] };
  });
  for (const row of rows) boughs[Math.min(count - 1, Math.floor(row.t * count))].rows.push(row);
  const at = (bough, u) => [bez(bough.from[0], bough.bend[0], bough.to[0], u), bez(bough.from[1], bough.bend[1], bough.to[1], u)];

  const under = (ctx) => {
    ctx.save();
    ctx.translate(0, -30);
    dust(ctx, seed + 11, ink, 420, 478);
    ctx.restore();
    ctx.lineWidth = 1;
    for (const [r, alpha] of [[330, 0.07], [220, 0.1], [110, 0.14]]) {
      ctx.strokeStyle = ink(0.3, alpha);
      ctx.beginPath();
      ctx.ellipse(0, 436, r, r * 0.085, 0, 0, TURN);
      ctx.stroke();
    }
    glow(ctx, 0, 430, 150, ink, 0.2, 0.14);
  };

  const steps = [];
  boughs.forEach((bough, k) => {
    const hits = bough.rows.filter((r) => r.hit).length;
    const life = bough.rows.length ? hits / bough.rows.length : 0.4;
    const low = k ? boughs[k - 1].from[1] : 436;
    const high = bough.from[1];
    steps.push({
      t: k / count,
      draw: (ctx) => {
        for (let s = 0; s < 11; s += 1) {
          const lane = (s - 5) / 5;
          const points = Array.from({ length: 13 }, (_, i) => {
            const y = mix(low, high, i / 12);
            const girth = 3 + 15 * clamp((y + 190) / 626) + 40 * Math.exp((y - 436) / 26);
            return [trunkX(y) + lane * girth + Math.sin(y / 34 + s * 1.7) * 1.8, y];
          });
          stroke(ctx, points, ink(k / count, (0.09 + 0.2 * life) * (1 - Math.abs(lane) * 0.4), 0.1), 1.1);
        }
      },
    });
    const n = bough.rows.length;
    bough.rows.forEach((row, j) => {
      const u0 = j / n;
      const u1 = (j + 1) / n;
      steps.push({
        t: Math.max(row.t, k / count),
        draw: (ctx) => {
          // A note let go leaves its piece of the bough dark.
          if (!row.hit) return;
          const { q, t, note } = row;
          const wood = Array.from({ length: 7 }, (_, i) => at(bough, mix(u0, u1, i / 6)));
          const girth = (1 - u0) * 6.5 * (1 - 0.5 * bough.h) + 0.9;
          stroke(ctx, wood, ink(t, 0.2 + 0.16 * q), girth);
          stroke(ctx, wood, ink(t, 0.25 + 0.4 * q, 0.55), Math.max(0.6, girth * 0.22));
          const [x, y] = at(bough, u1);
          const [px, py] = at(bough, Math.max(0, u1 - 0.04));
          const heading = Math.atan2(y - py, x - px);
          const own = seeded(seed ^ Math.imul(row.index + 1, 0x85ebca6b));
          const turn = LANE_TURN[note.lane] + clamp(row.delta, -0.15, 0.15) * 5 + (own() - 0.5) * 0.5;
          const length = 20 + row.pitch * 56 + own() * 10;
          const end = [x + Math.cos(heading + turn) * length, y + Math.sin(heading + turn) * length - 9];
          const knee = [x + Math.cos(heading + turn * 0.35) * length * 0.6, y + Math.sin(heading + turn * 0.35) * length * 0.6];
          ctx.strokeStyle = ink(t, 0.22 + 0.26 * q);
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(knee[0], knee[1], end[0], end[1]);
          ctx.stroke();
          if (note.duration && row.held > 0.1) {
            const drop = 24 + Math.min(note.duration, 3) * row.held * 52;
            const hang = Array.from({ length: 9 }, (_, i) => [end[0] + Math.sin(i / 8 * 2.4) * 9 * bough.side, end[1] + (drop * i) / 8]);
            stroke(ctx, hang, ink(t, 0.34, 0.2), 0.9);
            for (let i = 2; i < 9; i += 2) dot(ctx, hang[i][0], hang[i][1], 1.7, ink(t, 0.6, 0.45));
          }
          glow(ctx, end[0], end[1], 8 + 27 * q, ink, t, (0.14 + 0.36 * q) * weight);
          dot(ctx, end[0], end[1], 1.3 + 2.2 * q, ink(t, 0.4 + 0.55 * q, 0.7));
          if (row.grade === 'perfect') {
            const spin = own() * TURN;
            for (let p = 0; p < 5; p += 1) {
              const a = spin + (p / 5) * TURN;
              dot(ctx, end[0] + Math.cos(a) * 7.5, end[1] + Math.sin(a) * 7.5, 1.7, ink(t, 0.55 * weight, 0.35));
            }
          }
        },
      });
    });
  });
  steps.sort((a, b) => a.t - b.t);
  return { under, steps };
}

// Rings stacked from the first note to the last, seen a little from above.
function sculpture({ rows, seed, end, weight }, ink) {
  const squash = 0.29;
  const points = 96;
  const petals = 3 + (seed % 4);
  const height = (t) => 352 - 720 * t;
  const girth = (t, pitch) => (104 + 215 * pitch) * (0.4 + 0.6 * Math.max(0, Math.sin(Math.PI * (0.09 + 0.83 * t))) ** 0.8);
  let smooth = 0.5;
  let drift = 0;
  const rings = rows.map((row) => {
    smooth += (row.pitch - smooth) * 0.16;
    drift += clamp(row.delta, -0.15, 0.15) * 0.9;
    const lift = height(row.t);
    const radius = girth(row.t, smooth);
    const phase = row.t * TURN * 1.4 + drift;
    const bulge = -Math.PI / 4 + (3 - row.note.lane) * (Math.PI / 2);
    const ring = (angle) => {
      const away = Math.atan2(Math.sin(angle - bulge), Math.cos(angle - bulge));
      const r = radius * (1 + 0.085 * Math.cos(petals * (angle + phase * 0.4)) + 0.2 * Math.exp(-away * away * 6));
      return [Math.cos(angle) * r, lift + Math.sin(angle) * r * squash];
    };
    return { ring, line: Array.from({ length: points + 1 }, (_, i) => ring((i / points) * TURN)), bulge };
  });
  const under = (ctx) => {
    dust(ctx, seed + 13, ink, 360, 482);
    ctx.lineWidth = 1;
    for (const [r, alpha] of [[360, 0.06], [260, 0.1], [170, 0.13]]) {
      ctx.strokeStyle = ink(0.15, alpha);
      ctx.beginPath();
      ctx.ellipse(0, 396, r, r * squash * 0.8, 0, 0, TURN);
      ctx.stroke();
    }
    glow(ctx, 0, 396, 190, ink, 0.15, 0.1);
  };
  const half = points / 2;
  const steps = rows.map((row, i) => ({
    t: row.t,
    draw: (ctx) => {
      if (!row.hit) return;
      const { q, t, note } = row;
      const { line, bulge, ring } = rings[i];
      const alpha = (0.09 + 0.3 * q) * weight;
      const wide = 0.6 + 0.85 * q;
      stroke(ctx, line.slice(half), ink(t, alpha * 0.42), wide * 0.8);
      stroke(ctx, line.slice(0, half + 1), ink(t, alpha, 0.1), wide);
      if (rows[i - 1]?.hit) {
        for (let k = 0; k < points; k += 4) {
          stroke(ctx, [rings[i - 1].line[k], line[k]], ink(t, (k < half ? 0.16 : 0.06) * weight), 0.7);
        }
      }
      if (row.grade === 'perfect') {
        const [x, y] = ring(bulge);
        glow(ctx, x, y, 14, ink, t, 0.4 * weight);
        dot(ctx, x, y, 2.1, ink(t, 0.85, 0.7));
      }
      if (note.duration && row.held > 0.1) {
        const [x, y] = ring(bulge);
        const top = y - 720 * ((note.duration * row.held) / end);
        stroke(ctx, [[x, y], [x, top]], ink(t, 0.6, 0.25), 2.1);
        glow(ctx, x, top, 16, ink, t, 0.45);
        dot(ctx, x, top, 2.6, ink(t, 0.9, 0.6));
      }
    },
  }));
  return { under, steps };
}

// Four arms wound outward through the song, one to each key.
function galaxy({ rows, seed, end, weight }, ink) {
  const arm = (lane, t) => {
    const a = (lane * TURN) / 4 + t * 4.3 + 0.5;
    const r = 46 + 424 * t ** 0.86;
    return [Math.cos(a) * r, Math.sin(a) * r, a, r];
  };
  const frame = (ctx) => {
    ctx.rotate(-0.36);
    ctx.scale(1.04, 0.66);
  };
  const under = (ctx) => {
    dust(ctx, seed + 17, ink, 1100, 520);
    glow(ctx, 0, 0, 210, ink, 0.15, 0.24);
    glow(ctx, 0, 0, 62, ink, 0.3, 0.42);
    // The arms as they would be if nothing were played: barely there.
    for (let lane = 0; lane < 4; lane += 1) {
      stroke(ctx, Array.from({ length: 90 }, (_, i) => arm(lane, i / 89)), ink(lane / 3, 0.07), 1);
    }
  };
  const byIndex = new Map(rows.map((row) => [row.index, row]));
  const before = [null, null, null, null];
  const steps = rows.map((row) => {
    const { note, q, t } = row;
    const last = before[note.lane];
    before[note.lane] = row;
    return {
      t,
      draw: (ctx) => {
        if (!row.hit) return;
        const lane = note.lane;
        const random = seeded(seed ^ Math.imul(row.index + 1, 0xc2b2ae35));
        const from = last?.hit && t - last.t < 0.1 ? last.t : Math.max(0, t - 0.012);
        const spread = { perfect: 9, great: 17, good: 30 }[row.grade] ?? 30;
        const many = Math.round({ perfect: 110, great: 70, good: 40 }[row.grade] * weight);
        const skew = clamp(row.delta, -0.15, 0.15) * 2.4;
        const gauss = () => (random() + random() + random() - 1.5) / 1.5;
        for (let i = 0; i < many; i += 1) {
          const [, , a, r] = arm(lane, mix(from, t, random()));
          const wide = spread * (0.45 + r / 420);
          const x = Math.cos(a + skew) * r + gauss() * wide * 1.6;
          const y = Math.sin(a + skew) * r + gauss() * wide * 1.6;
          const size = 0.7 + random() ** 3 * 2.8;
          ctx.fillStyle = ink(t * 0.8 + lane * 0.07, (0.16 + 0.5 * random()) * (0.4 + 0.6 * q), random() * 0.45);
          ctx.fillRect(x, y, size, size);
        }
        const [, , a, r] = arm(lane, t);
        const x = Math.cos(a + skew) * r;
        const y = Math.sin(a + skew) * r;
        glow(ctx, x, y, 7 + 19 * q, ink, t, 0.34 * q * weight);
        dot(ctx, x, y, 1 + 2 * q, ink(t, 0.5 + 0.4 * q, 0.75));
        if (note.duration && row.held > 0.1) {
          const to = clamp((note.time + note.duration * row.held) / end);
          const streak = Array.from({ length: 24 }, (_, i) => {
            const [, , along, reach] = arm(lane, mix(t, to, i / 23));
            return [Math.cos(along + skew) * reach, Math.sin(along + skew) * reach];
          });
          stroke(ctx, streak, ink(t, 0.16), 9);
          stroke(ctx, streak, ink(t, 0.7, 0.4), 1.8);
        }
        const other = byIndex.get(note.partner);
        if (other?.hit && other.index < row.index) {
          const b = arm(other.note.lane, t)[2] + skew;
          const short = Math.atan2(Math.sin(b - a - skew), Math.cos(b - a - skew));
          ctx.strokeStyle = ink(t, 0.26, 0.3);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(0, 0, r, a + skew, a + skew + short, short < 0);
          ctx.stroke();
        }
        if (row.grade === 'perfect') glow(ctx, 0, 0, 50 + 90 * t, ink, t, 0.012 * weight);
      },
    };
  });
  return { frame, under, steps };
}

// One sheet of fine strands falling through the song, turning over as it goes.
function ribbon({ rows, seed, weight }, ink) {
  const random = seeded(seed + 19);
  const swing = 0.95 + random() * 0.6;
  const p1 = random() * TURN;
  const p2 = random() * TURN;
  const p3 = random() * TURN;
  const centre = (t) => [
    220 * Math.sin(t * TURN * swing + p1) * (0.55 + 0.45 * Math.sin(Math.PI * t)) + 72 * Math.sin(t * TURN * 2.7 + p2),
    -424 + 848 * t + 42 * Math.sin(t * TURN * 2.3 + p3),
  ];
  const strands = 33;
  let pitch = rows[0]?.pitch ?? 0.5;
  let drift = 0;
  const states = rows.map((row) => {
    const was = { pitch, drift };
    pitch += (row.pitch - pitch) * 0.22;
    drift += clamp(row.delta, -0.15, 0.15) * 2.2;
    return { was, now: { pitch, drift } };
  });
  const point = (t, k, size, turn) => {
    const [x, y] = centre(t);
    const [ax, ay] = centre(t + 0.002);
    const length = Math.hypot(ax - x, ay - y) || 1;
    const twist = t * TURN * 2.1 + turn + k * 0.95;
    const reach = (88 + 176 * size) * (0.3 + 0.7 * Math.sin(Math.PI * (0.04 + 0.92 * t))) * k * Math.cos(twist);
    return [x - ((ay - y) / length) * reach, y + ((ax - x) / length) * reach + Math.sin(twist) * k * 46, Math.sin(twist)];
  };
  const under = (ctx) => {
    dust(ctx, seed + 23, ink, 520, 490);
    stroke(ctx, Array.from({ length: 200 }, (_, i) => centre(i / 199)), ink(0.5, 0.07), 0.8);
  };
  const steps = rows.map((row, i) => ({
    t: row.t,
    draw: (ctx) => {
      if (!row.hit) return;
      const { q, t } = row;
      const from = i ? rows[i - 1].t : Math.max(0, t - 0.03);
      if (t - from < 1e-5) return;
      const { was, now } = states[i];
      const every = { perfect: 1, great: 2, good: 4 }[row.grade] ?? 4;
      const cuts = Math.max(6, Math.ceil((t - from) * 520));
      for (let s = 0; s < strands; s += 1) {
        const edge = s === 0 || s === strands - 1;
        if (s % every && !edge) continue;
        const k = (s / (strands - 1)) * 2 - 1;
        let face = 0;
        const line = Array.from({ length: cuts + 1 }, (_, c) => {
          const u = c / cuts;
          const [x, y, z] = point(mix(from, t, u), k, mix(was.pitch, now.pitch, u), mix(was.drift, now.drift, u));
          face += z;
          return [x, y];
        });
        const lit = 0.5 + 0.5 * (face / (cuts + 1));
        const alpha = (edge ? 0.5 + 0.34 * q : (0.13 + 0.38 * lit) * (0.45 + 0.55 * q)) * weight;
        stroke(ctx, line, ink(mix(t, (k + 1) / 2, 0.35), alpha, edge ? 0.45 : lit * 0.16), edge ? 1.5 : 1.1);
      }
      if (row.grade === 'perfect') {
        const [x, y] = point(t, row.note.lane % 2 ? 1 : -1, now.pitch, now.drift);
        glow(ctx, x, y, 15, ink, t, 0.42 * weight);
        dot(ctx, x, y, 1.9, ink(t, 0.85, 0.7));
      }
      if (row.note.duration && row.held > 0.1) {
        const [x, y] = centre(t);
        glow(ctx, x, y, 30 + 30 * row.held, ink, t, 0.24);
        dot(ctx, x, y, 3, ink(t, 0.8, 0.6));
      }
    },
  }));
  return { under, steps };
}

// Two turning circles, decaying slowly. Timing turns one against the other.
function curve({ rows, seed, weight }, ink) {
  const pairs = [[2, 3], [3, 4], [3, 5], [4, 5], [5, 7], [2, 5]];
  const [a, b] = pairs[seed % pairs.length];
  const span = TURN * 13;
  const random = seeded(seed + 29);
  const start = random() * TURN;
  let drift = 0;
  let pitch = 0.5;
  const states = rows.map((row) => {
    const was = { drift, pitch };
    drift += clamp(row.delta, -0.15, 0.15) * 1.5;
    pitch += (row.pitch - pitch) * 0.18;
    return { was, now: { drift, pitch } };
  });
  const point = (u, turn, size) => {
    const fade = Math.exp(-u / (span * 2.6));
    const first = 262 * (0.86 + 0.28 * size) * fade;
    const second = 188 * fade;
    const one = a * u + start + turn;
    const two = -(b + 0.0125) * u;
    return [first * Math.cos(one) + second * Math.cos(two), first * Math.sin(one) + second * Math.sin(two)];
  };
  const under = (ctx) => {
    dust(ctx, seed + 31, ink, 520, 490);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = ink(0.5, 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, 486, 0, TURN);
    ctx.stroke();
    glow(ctx, 0, 0, 170, ink, 0.5, 0.08);
  };
  const steps = rows.map((row, i) => ({
    t: row.t,
    draw: (ctx) => {
      if (!row.hit) return;
      const { q, t, note } = row;
      // Held notes keep drawing past their start, as far as they were held.
      const from = (i ? rows[i - 1].t : Math.max(0, t - 0.02)) * span;
      const to = t * span;
      if (to - from < 1e-4) return;
      const { was, now } = states[i];
      const cuts = Math.min(900, Math.max(8, Math.ceil((to - from) * Math.max(a, b) * 7)));
      const line = (scale) => Array.from({ length: cuts + 1 }, (_, c) => {
        const u = c / cuts;
        const [x, y] = point(mix(from, to, u), mix(was.drift, now.drift, u), mix(was.pitch, now.pitch, u));
        return [x * scale, y * scale];
      });
      stroke(ctx, line(1), ink(t, (0.17 + 0.46 * q) * weight, 0.12), 0.65 + 1.05 * q);
      if (row.grade !== 'good') stroke(ctx, line(0.9), ink(1 - t, 0.14 * q * weight), 0.7);
      const [x, y] = point(to, now.drift, now.pitch);
      if (row.grade === 'perfect') {
        glow(ctx, x, y, 17, ink, t, 0.4 * weight);
        dot(ctx, x, y, 2.3, ink(t, 0.9, 0.7));
      }
      if (note.duration && row.held > 0.1) {
        ctx.strokeStyle = ink(t, 0.6, 0.3);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(x, y, 7 + 11 * row.held, 0, TURN);
        ctx.stroke();
      }
    },
  }));
  return { under, steps };
}

const PLANS = { constellation, tree, sculpture, galaxy, ribbon, curve };

// The night the pictures hang on, over the whole of width by height.
export function paintNight(ctx, width, height, ink) {
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, width, height);
  const size = Math.max(width, height);
  for (const [x, y, t, alpha] of [[0.5, 0.4, 0.1, 0.11], [0.2, 0.92, 0.9, 0.07]]) {
    const light = ctx.createRadialGradient(width * x, height * y, 0, width * x, height * y, size * 0.62);
    light.addColorStop(0, ink(t, alpha));
    light.addColorStop(1, ink(t, 0));
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
  }
}

// Draws one picture bit by bit: `to(progress)` adds what has happened since the last call.
export function painter(ctx, { kind = 'constellation', events, song, look, width, height, backdrop = true }) {
  const ink = inks(song, look);
  const plan = (PLANS[kind] ?? constellation)(perform(events, song), ink);
  let next = 0;
  let begun = false;
  return {
    steps: plan.steps.length,
    to(progress = 1) {
      const reached = clamp(progress);
      ctx.save();
      if (!begun && backdrop) paintNight(ctx, width, height, ink);
      const scale = Math.min(width, height) / 1000;
      ctx.translate(width / 2, height / 2);
      ctx.scale(scale, scale);
      plan.frame?.(ctx);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (!begun) plan.under(ctx);
      begun = true;
      while (next < plan.steps.length && (reached >= 1 || plan.steps[next].t <= reached)) {
        plan.steps[next].draw(ctx);
        next += 1;
      }
      ctx.restore();
    },
  };
}

export function draw(ctx, options) {
  painter(ctx, options).to(options.progress ?? 1);
}
