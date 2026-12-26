// What a caught note looks like, in eleven ways, and the longer moments: the ghost's notes
// and the celebrations. A hit style is told how good the press was and answers in kind: good
// is one small gesture, great a fuller one, perfect adds a second voice of its own. Bigger,
// never brighter.

import { clamp, smooth } from '../motion/spring.js';

const TAU = Math.PI * 2;
const PRISM = [[1, 0.28, 0.36], [0.32, 1, 0.58], [0.40, 0.50, 1]];
const rand = (a, b) => a + Math.random() * (b - a);

// The note's own light falling into its key. Most styles keep it: it ties target to finger.
function fall(fx, h) {
  fx.drop(h.x, h.y, h.keyX, h.keyY, h.bright, h.strength);
}

// Each takes the effects pools and one hit:
// { x, y, keyX, keyY, color, bright, grade, tier 0..2, strength, combo, chord, calm, unit, key }
const STYLES = {
  // The original.
  light(fx, h) {
    const { x, y, unit: u, strength, combo } = h;
    fall(fx, h);
    fx.ripple(x, y, { from: 20 * u, to: ((h.chord ? 58 : 46) + strength * 12 + combo * 8) * u, life: 0.42 + 0.1 * strength, alpha: 0.3 + 0.55 * strength, color: h.bright, width: 1.15 });
    if (h.tier === 2 && !h.calm) {
      fx.ripple(x, y, { from: 18 * u, to: (78 + combo * 22) * u, life: 0.62, alpha: 0.2 + 0.08 * combo, color: h.color, width: 0.6, delay: 0.04 });
      fx.burst(x, y, 8 + combo * 6, h.bright, { speed: 150 * u, up: 46 * u, life: 0.55 });
    }
  },

  // A drop on still water: flat rings in perspective, and for a perfect one, the splash.
  ripples(fx, h) {
    const { x, y, unit: u, strength } = h;
    fall(fx, h);
    for (let i = 0; i <= h.tier; i += 1) {
      fx.stroke(x, y, i ? h.color : h.bright, { from: 20 * u, to: (78 + i * 30 + h.combo * 8) * u, squash: 0.4, life: 0.5 + i * 0.12, width: 1.3 - i * 0.3, alpha: (0.85 - i * 0.2) * strength, delay: i * 0.075 });
    }
    if (h.tier < 2) return;
    for (let i = -2; i <= 2; i += 1) fx.streak(x + i * 5 * u, y, i * 34 * u + rand(-12, 12), (-170 + Math.abs(i) * 24) * u, h.bright, { life: 0.34, fall: 900 * u, drag: 0.4, width: 0.6, tail: 0.04, alpha: 0.75 });
  },

  // Clean circles.
  rings(fx, h) {
    const { x, y, unit: u, strength } = h;
    fall(fx, h);
    fx.stroke(x, y, h.bright, { from: 18 * u, to: (38 + 22 * strength) * u, life: 0.42, width: 1.2, alpha: 0.9 * strength });
    if (h.tier > 0) fx.stroke(x, y, h.color, { from: 16 * u, to: (64 + h.combo * 10) * u, life: 0.5, width: 0.8, alpha: 0.55, delay: 0.05 });
    if (h.tier < 2) return;
    fx.stroke(x, y, h.color, { from: 22 * u, to: (94 + h.combo * 18) * u, life: 0.64, width: 0.6, alpha: 0.4, delay: 0.1 });
    fx.stroke(x, y, h.bright, { from: 4 * u, to: 22 * u, life: 0.22, width: 1.6, alpha: 0.7 });
  },

  // A breath of fine particles.
  dust(fx, h) {
    const { x, y, unit: u } = h;
    fall(fx, h);
    const n = Math.round([11, 24, 46][h.tier] * fx.density);
    for (let i = 0; i < n; i += 1) {
      const angle = rand(-Math.PI, 0) * (i % 5 ? 1 : -0.3);
      const speed = rand(60, [180, 250, 360][h.tier]) * u;
      fx.spark(x + rand(-14, 14) * u, y + rand(-4, 4), Math.cos(angle) * speed, Math.sin(angle) * speed * 0.75, i % 3 ? h.bright : h.color, rand(0.5, 1.2), rand(1, 2), 0.85, 30);
    }
    fx.ripple(x, y, { from: 14 * u, to: 34 * u, life: 0.3, alpha: 0.4 * h.strength, color: h.bright });
  },

  // The string itself takes the note and rings in a standing wave.
  resonance(fx, h) {
    fall(fx, h);
    const k = h.key;
    k.waveAge = 0;
    k.waveAmp = (5 + 6 * h.strength) * h.unit;
    k.waveMode = [2, 3, 5][h.tier];
    fx.stroke(h.x, h.y, h.bright, { from: 17 * h.unit, to: (28 + 14 * h.strength) * h.unit, life: 0.3, width: 1, alpha: 0.7 * h.strength });
    if (h.tier === 2) fx.stroke(h.x, h.y, h.color, { from: 20 * h.unit, to: 66 * h.unit, squash: 0.22, life: 0.5, alpha: 0.6 });
  },

  // Light gathered from around the target and drawn down into the key.
  absorb(fx, h) {
    const { x, y, unit: u, strength } = h;
    fall(fx, h);
    const n = Math.round([7, 12, 20][h.tier] * Math.max(fx.density, 0.3));
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * TAU + rand(-0.2, 0.2);
      const r = rand(34, h.tier === 2 ? 82 : 60) * u;
      fx.pull(x + Math.cos(angle) * r, y + Math.sin(angle) * r * 0.75, h.keyX, h.keyY, i % 2 ? h.bright : h.color, { life: rand(0.26, 0.42), size: rand(1.4, 2.6), swing: rand(-22, 22) * u });
    }
    fx.stroke(x, y, h.bright, { from: (46 + 20 * strength) * u, to: 8 * u, life: 0.22, width: 1, alpha: 0.7 * strength });
    if (h.tier === 2) fx.stroke(x, y, h.color, { from: 92 * u, to: 14 * u, life: 0.34, width: 0.7, alpha: 0.5, delay: 0.03 });
  },

  // Space gives way for a moment: the lanes are drawn toward the note and let go.
  gravity(fx, h) {
    const { x, y, unit: u, strength } = h;
    fall(fx, h);
    if (!h.calm) fx.bend(x, y, { amount: 30 * strength * u, radius: (80 + 80 * strength) * u, life: 0.55 });
    fx.stroke(x, y, h.bright, { from: (42 + 34 * strength) * u, to: 12 * u, life: 0.3, width: 1.2, alpha: 0.8 * strength, squash: 0.62 });
    if (h.tier > 0) fx.stroke(x, y, h.color, { from: 14 * u, to: (70 + 24 * strength) * u, life: 0.46, width: 0.8, alpha: 0.55, delay: 0.1, squash: 0.62 });
    if (h.tier < 2) return;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * TAU;
      fx.pull(x + Math.cos(angle) * 56 * u, y + Math.sin(angle) * 34 * u, x, y, h.bright, { life: 0.42, size: 2, swing: 34 * u });
    }
  },

  // The surface swells and settles, the key with it.
  deform(fx, h) {
    const { x, y, unit: u, strength } = h;
    fall(fx, h);
    if (!h.calm) h.key.jelly.velocity += 0.34 * strength;
    fx.stroke(x, y, h.bright, { from: 17 * u, to: (26 + 14 * strength) * u, life: 0.5, width: 1.3, alpha: 0.85 * strength, lobes: 3, wobble: 0.24 });
    if (h.tier > 0) fx.stroke(x, y, h.color, { from: 22 * u, to: 58 * u, life: 0.55, width: 0.8, alpha: 0.45, lobes: 4, wobble: 0.16, delay: 0.05 });
    if (h.tier === 2) {
      fx.stroke(x, y, h.color, { from: 26 * u, to: 86 * u, life: 0.66, width: 0.6, alpha: 0.34, lobes: 5, wobble: 0.12, delay: 0.1 });
      if (!h.calm) fx.bend(x, y, { amount: 6 * u, radius: 90 * u, life: 0.4 });
    }
  },

  // A clean break into thin splinters that fall away below.
  shatter(fx, h) {
    const { x, y, unit: u } = h;
    fall(fx, h);
    const n = [4, 7, 13][h.tier];
    for (let i = 0; i < n; i += 1) {
      const angle = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * 3.6 + rand(-0.2, 0.2);
      const speed = rand(150, [220, 280, 390][h.tier]) * u;
      fx.shard(x + Math.cos(angle) * 12 * u, y + Math.sin(angle) * 8 * u, Math.cos(angle) * speed, Math.sin(angle) * speed, i % 3 ? h.bright : h.color, { size: rand(7, 13) * u, life: rand(0.36, 0.62), fall: 760 * u, alpha: 0.85 });
    }
    fx.ripple(x, y, { from: 14 * u, to: 38 * u, life: 0.24, alpha: 0.6 * h.strength, color: h.bright });
    if (h.tier < 2) return;
    for (let i = 0; i < 4; i += 1) {
      const angle = Math.PI / 4 + (i * Math.PI) / 2;
      fx.streak(x, y, Math.cos(angle) * 420 * u, Math.sin(angle) * 420 * u, h.bright, { life: 0.16, fall: 0, drag: 6, width: 0.7, tail: 0.07 });
    }
  },

  // Sparks thrown upward that leave their paths behind.
  comet(fx, h) {
    const { x, y, unit: u } = h;
    fall(fx, h);
    const n = [3, 5, 10][h.tier];
    for (let i = 0; i < n; i += 1) {
      const angle = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * (h.tier === 2 ? 2.9 : 1.9) + rand(-0.1, 0.1);
      const speed = rand(360, [460, 540, 660][h.tier]) * u;
      fx.streak(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, i % 2 ? h.bright : h.color, { life: rand(0.4, 0.62), fall: 700 * u, drag: 2.6, width: 1, tail: 0.13, alpha: 0.85 });
    }
    fx.ripple(x, y, { from: 16 * u, to: 40 * u, life: 0.3, alpha: 0.5 * h.strength, color: h.bright });
  },

  // White light pulled apart into its colours.
  chroma(fx, h) {
    const { x, y, unit: u, strength } = h;
    fall(fx, h);
    const reach = (36 + 24 * strength + h.combo * 8) * u;
    for (let i = 0; i < 3; i += 1) {
      const spread = (i - 1) * (2 + 3 * strength) * u;
      fx.stroke(x + spread, y, PRISM[i], { from: 14 * u, to: reach + (i - 1) * 6 * u * strength, life: 0.44, width: 1, alpha: 0.75 * strength });
    }
    if (h.tier > 0) fx.ripple(x, y, { from: 10 * u, to: 28 * u, life: 0.2, alpha: 0.6, color: h.bright });
    if (h.tier < 2) return;
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TAU + 0.26;
      fx.streak(x, y, Math.cos(angle) * 340 * u, Math.sin(angle) * 240 * u, PRISM[i % 3], { life: 0.26, fall: 0, drag: 5.5, width: 0.7, tail: 0.08, alpha: 0.85 });
    }
  },
};

export const HIT_STYLES = Object.keys(STYLES);

export function strike(fx, style, hit) {
  // Under reduced motion every style but the original becomes one still ring that fades.
  if (hit.calm && style !== 'light') {
    fx.drop(hit.x, hit.y, hit.keyX, hit.keyY, hit.bright, hit.strength);
    const r = (26 + 10 * hit.strength) * hit.unit;
    fx.stroke(hit.x, hit.y, hit.bright, { from: r, to: r, life: 0.4, width: 0.8 + 0.6 * hit.strength, alpha: 0.7 * hit.strength });
    return;
  }
  (STYLES[style] ?? STYLES.light)(fx, hit);
}

const PALE = [0.80, 0.85, 0.95];

// The ghost's notes: thin, pale, broken rings around the targets. Nothing the player does
// makes a ring with gaps, so the two are never confused.
export function drawGhost(strips, ghost, time, paths, size, calm, scratch) {
  ghost.at(time);
  for (let n = 0; n < ghost.count; n += 1) {
    const note = ghost.recent[n];
    const age = time - note.time;
    if (age < 0 || age >= 0.5 || note.grade === 'miss') continue;
    const t = age / 0.5;
    const p = paths.at(note.lane, 1, scratch);
    const radius = size * (calm ? 1.75 : 2.1 - 0.4 * (1 - (1 - t) ** 3));
    const alpha = 0.5 * (1 - t) ** 1.2 * Math.min(1, age * 30);
    for (let arc = 0; arc < 4; arc += 1) {
      strips.begin();
      for (let i = 0; i <= 8; i += 1) {
        const a = (arc + 0.5) * (Math.PI / 2) + (i / 8 - 0.5) * 0.95;
        strips.point(p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius, 3, 0.45, PALE, alpha);
      }
      strips.end();
    }
  }
}

const GOLD = [1, 0.90, 0.68];
export const CELEBRATION = 2.5;

// The end of a clean performance. Four arcs in the lane colours close into one ring round the
// portrait, which breathes out once. A flawless one draws a fine gold rosette round it too.
// `show`: { x, y, radius, age, flawless, calm, colors }
export function celebrate(strips, points, show) {
  const { x, y, age, calm, colors } = show;
  if (age >= CELEBRATION) return;
  const fade = clamp(age * 4) * clamp((CELEBRATION - age) / 0.8);
  const drawn = calm ? 1 : smooth(clamp(age / 1.15));
  const breath = calm ? 1 : 1 + 0.09 * smooth(clamp((age - 1.05) / 1.45));
  const radius = show.radius * breath;
  const settle = smooth(clamp((age - 0.9) / 0.5));
  for (let lane = 0; lane < 4; lane += 1) {
    // Each arc starts on its own diagonal and sweeps a quarter turn to meet the next.
    const start = -Math.PI * 0.75 + (lane === 0 ? 0 : lane === 1 ? -Math.PI / 2 : lane === 2 ? Math.PI : Math.PI / 2);
    const sweep = (Math.PI / 2) * drawn;
    strips.begin();
    for (let i = 0; i <= 30; i += 1) {
      const a = start + sweep * (i / 30);
      strips.point(x + Math.cos(a) * radius, y + Math.sin(a) * radius, 9, 0.9, colors[lane], fade * (0.55 - 0.2 * settle + 0.3 * (i / 30) * (1 - settle)));
    }
    strips.end();
    const end = start + sweep;
    points.add(0, x + Math.cos(end) * radius, y + Math.sin(end) * radius, 22, colors[lane], fade * (1 - settle) * 0.9);
  }
  if (!calm && age > 1) {
    const out = smooth(clamp((age - 1) / 1.5));
    for (let i = 0; i < 44; i += 1) {
      const a = i * 2.399963;
      const r = radius * (1 + out * (0.12 + 0.3 * ((i * 0.618) % 1)));
      points.add(5, x + Math.cos(a) * r, y + Math.sin(a) * r - out * 14, 4 + (i % 3) * 1.5, show.flawless && i % 2 ? GOLD : colors[i % 4], fade * (1 - out * 0.7) * 0.8);
    }
  }
  if (!show.flawless) return;
  const shown = calm ? 1 : smooth(clamp((age - 0.35) / 1.5));
  if (shown <= 0) return;
  for (let layer = 0; layer < 2; layer += 1) {
    strips.begin();
    for (let i = 0; i <= 240; i += 1) {
      const a = (i / 240) * TAU * shown - Math.PI / 2;
      const r = radius * (1.16 + 0.075 * Math.cos(12 * a + layer * Math.PI + (calm ? 0 : age * 0.5 * (layer ? -1 : 1))));
      strips.point(x + Math.cos(a) * r, y + Math.sin(a) * r, 4, 0.45, GOLD, fade * 0.5);
    }
    strips.end();
  }
}
