// Fixed pools of short-lived light. Starting an effect never allocates, and a full pool
// recycles its oldest entry, so fast passages stay crisp instead of queueing up. Everything
// here is added light: it can brighten a note but never cover one.

const pool = (size, make) => ({ items: Array.from({ length: size }, () => ({ age: 9, life: 1, color: [0, 0, 0], ...make?.() })), next: 0 });

// The colour is copied, so a caller may hand over a scratch array.
function take(set, color) {
  const item = set.items[set.next];
  set.next = (set.next + 1) % set.items.length;
  item.age = 0;
  item.color[0] = color[0];
  item.color[1] = color[1];
  item.color[2] = color[2];
  return item;
}

const TAU = Math.PI * 2;
const STEPS = 44;
const WHITE = [1, 1, 1];

export class Effects {
  constructor() {
    this.ripples = pool(28);
    this.sparks = pool(220);
    this.drops = pool(16);
    this.arcs = pool(6);
    this.strokes = pool(36);    // drawn outlines: flat water rings, wobbling shapes, dashes
    this.shards = pool(72);
    this.streaks = pool(80);    // thrown points that leave a line behind
    this.pulls = pool(80);      // points drawn into somewhere
    this.bends = pool(5);       // places where the lanes give way
    this.sets = [this.ripples, this.drops, this.arcs, this.strokes, this.shards, this.streaks, this.pulls, this.bends];
    this.density = 1;
    this.at = { x: 0, y: 0 };
  }

  clear() {
    for (const set of this.sets) for (const e of set.items) e.age = e.life;
    for (const s of this.sparks.items) s.age = s.life;
  }

  ripple(x, y, { from = 12, to = 80, life = 0.7, width = 0.9, alpha = 0.7, color, delay = 0 }) {
    const r = take(this.ripples, color);
    r.x = x;
    r.y = y;
    r.from = from;
    r.to = to;
    r.life = life;
    r.width = width;
    r.alpha = alpha;
    r.age = -delay;
  }

  stroke(x, y, color, { from = 10, to = 60, life = 0.5, width = 0.9, alpha = 0.6, squash = 1, lobes = 0, wobble = 0, delay = 0 } = {}) {
    const s = take(this.strokes, color);
    s.x = x;
    s.y = y;
    s.from = from;
    s.to = to;
    s.life = life;
    s.width = width;
    s.alpha = alpha;
    s.squash = squash;
    s.lobes = lobes;
    s.wobble = wobble;
    s.turn = Math.random() * TAU;
    s.age = -delay;
  }

  drop(x, y, toX, toY, color, alpha = 1) {
    const d = take(this.drops, color);
    d.x = x;
    d.y = y;
    d.toX = toX;
    d.toY = toY;
    d.alpha = alpha;
    d.life = 0.2;
  }

  arc(x1, y1, x2, y2, color) {
    const a = take(this.arcs, color);
    a.paths = null;
    a.x1 = x1;
    a.y1 = y1;
    a.x2 = x2;
    a.y2 = y2;
    a.life = 0.6;
  }

  // The same link for a circle: round the centre from one target to the other.
  sweep(paths, from, to, color) {
    const a = take(this.arcs, color);
    a.paths = paths;
    a.from = from;
    a.to = to;
    a.life = 0.6;
  }

  spark(x, y, vx, vy, color, life, size, alpha, float) {
    const s = take(this.sparks, color);
    s.x = x;
    s.y = y;
    s.vx = vx;
    s.vy = vy;
    s.life = life;
    s.size = size;
    s.alpha = alpha;
    s.float = float;
  }

  burst(x, y, count, color, { speed = 90, up = 40, life = 0.9, size = 2.4 } = {}) {
    const n = Math.round(count * this.density);
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * TAU + Math.random() * 0.9;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.spark(x, y, Math.cos(angle) * v, Math.sin(angle) * v * 0.7 - up, color, life * (0.6 + Math.random() * 0.5), size * (0.6 + Math.random() * 0.7), 0.9, 26);
    }
  }

  mote(x, y, color, { vx = 0, vy = -8, life = 4, size = 2, alpha = 0.4 } = {}) {
    this.spark(x, y, vx, vy, color, life, size, alpha, 0);
  }

  shard(x, y, vx, vy, color, { size = 7, life = 0.6, alpha = 0.7, fall = 520 } = {}) {
    const s = take(this.shards, color);
    s.x = x;
    s.y = y;
    s.vx = vx;
    s.vy = vy;
    s.size = size;
    s.life = life;
    s.alpha = alpha;
    s.fall = fall;
    s.turn = Math.random() * TAU;
    s.spin = (Math.random() - 0.5) * 16;
    s.skew = 0.35 + Math.random() * 0.5;
  }

  streak(x, y, vx, vy, color, { life = 0.6, alpha = 0.7, fall = 360, drag = 2, width = 0.9, tail = 0.08 } = {}) {
    const s = take(this.streaks, color);
    s.x = x;
    s.y = y;
    s.vx = vx;
    s.vy = vy;
    s.life = life;
    s.alpha = alpha;
    s.fall = fall;
    s.drag = drag;
    s.width = width;
    s.tail = tail;
  }

  // A point that starts at (x, y) and is drawn, swinging a little, into (toX, toY).
  pull(x, y, toX, toY, color, { life = 0.34, alpha = 0.8, size = 2.2, swing = 20 } = {}) {
    const p = take(this.pulls, color);
    p.x = x;
    p.y = y;
    p.toX = toX;
    p.toY = toY;
    p.life = life;
    p.alpha = alpha;
    p.size = size;
    p.swing = swing;
  }

  bend(x, y, { amount = 10, radius = 100, life = 0.6 } = {}) {
    const b = take(this.bends, WHITE);
    b.x = x;
    b.y = y;
    b.amount = amount;
    b.radius = radius;
    b.life = life;
  }

  // Where a point of a lane appears while space is giving way near it.
  warp(point) {
    for (const b of this.bends.items) {
      if (b.age >= b.life) continue;
      const dx = point.x - b.x;
      const dy = point.y - b.y;
      // sqrt rather than hypot, which allocates and this runs for every point of a lane.
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > b.radius || d < 1e-3) continue;
      const t = b.age / b.life;
      const near = d / b.radius;
      // Drawn in, then let out past where it was.
      const give = b.amount * Math.sin(t * Math.PI * 2.2) * (1 - t) ** 1.5 * 4 * near * (1 - near);
      point.x -= (dx / d) * give;
      point.y -= (dy / d) * give;
    }
    return point;
  }

  update(dt) {
    for (const set of this.sets) for (const e of set.items) if (e.age < e.life) e.age += dt;
    for (const s of this.sparks.items) {
      if (s.age >= s.life) continue;
      s.age += dt;
      const drag = s.float ? Math.exp(-3.2 * dt) : Math.exp(-0.2 * dt);
      s.vx *= drag;
      s.vy = s.vy * drag - s.float * dt * 0.6;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    for (const s of this.shards.items) {
      if (s.age >= s.life) continue;
      s.vy += s.fall * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.turn += s.spin * dt;
    }
    for (const s of this.streaks.items) {
      if (s.age >= s.life) continue;
      const drag = Math.exp(-s.drag * dt);
      s.vx *= drag;
      s.vy = s.vy * drag + s.fall * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
  }

  draw(points, strips) {
    for (const a of this.arcs.items) {
      if (a.age >= a.life) continue;
      const t = a.age / a.life;
      const lift = 20 + 26 * (1 - (1 - t) ** 3);
      strips.begin();
      for (let i = 0; i <= 28; i += 1) {
        const u = i / 28;
        const s = Math.sin(Math.PI * u);
        let x;
        let y;
        if (a.paths) {
          // Inward, so the link never crosses the pads.
          const p = a.paths.at(a.paths.between(a.from, a.to, u), 1 - (s * lift * 0.7) / a.paths.length, this.at);
          x = p.x;
          y = p.y;
        } else {
          x = a.x1 + (a.x2 - a.x1) * u;
          y = a.y1 + (a.y2 - a.y1) * u - s * lift;
        }
        strips.point(x, y, 9, 0.8, a.color, (1 - t) ** 1.6 * (0.35 + 0.65 * s) * 0.9);
      }
      strips.end();
    }
    for (const s of this.strokes.items) {
      if (s.age < 0 || s.age >= s.life) continue;
      const t = s.age / s.life;
      const radius = s.from + (s.to - s.from) * (1 - (1 - t) ** 2.6);
      const alpha = s.alpha * (1 - t) ** 1.6;
      const wobble = s.wobble * (1 - t) * Math.cos(t * 16);
      strips.begin();
      for (let i = 0; i <= STEPS; i += 1) {
        const a = (i / STEPS) * TAU;
        const r = radius * (1 + (s.lobes ? wobble * Math.cos(s.lobes * a + s.turn) : 0));
        strips.point(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r * s.squash, 5, s.width * 0.6, s.color, alpha);
      }
      strips.end();
    }
    for (const s of this.shards.items) {
      if (s.age >= s.life) continue;
      const t = s.age / s.life;
      const alpha = s.alpha * (1 - t) ** 1.4;
      strips.begin();
      for (let i = 0; i <= 3; i += 1) {
        const a = s.turn + (i % 3) * (TAU / 3);
        const r = s.size * (i % 3 === 1 ? s.skew : 1);
        strips.point(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 4, 0.7, s.color, alpha);
      }
      strips.end();
    }
    for (const s of this.streaks.items) {
      if (s.age >= s.life) continue;
      const t = s.age / s.life;
      const alpha = s.alpha * (1 - t) ** 1.3;
      const tail = s.tail * Math.min(1, s.age * 14);
      strips.begin();
      strips.point(s.x - s.vx * tail, s.y - s.vy * tail, 3, 0.2, s.color, 0);
      strips.point(s.x - s.vx * tail * 0.5, s.y - s.vy * tail * 0.5, 4, s.width * 0.7, s.color, alpha * 0.55);
      strips.point(s.x, s.y, 5, s.width, s.color, alpha);
      strips.end();
      points.add(5, s.x, s.y, 5.5, s.color, alpha);
    }
    for (const r of this.ripples.items) {
      if (r.age < 0 || r.age >= r.life) continue;
      const t = r.age / r.life;
      const radius = r.from + (r.to - r.from) * (1 - (1 - t) ** 2.8);
      points.add(2, r.x, r.y, radius + 7, r.color, r.alpha * (1 - t) ** 1.7, r.width);
    }
    for (const d of this.drops.items) {
      if (d.age >= d.life) continue;
      const t = d.age / d.life;
      const k = t * t * (3 - 2 * t);
      points.add(0, d.x + (d.toX - d.x) * k, d.y + (d.toY - d.y) * k, 34 * (1 - t * 0.4), d.color, d.alpha * (1 - t) * 0.9);
    }
    for (const p of this.pulls.items) {
      if (p.age >= p.life) continue;
      const t = p.age / p.life;
      const k = t * t * t;
      const swing = Math.sin(Math.PI * t) * p.swing;
      const x = p.x + (p.toX - p.x) * k;
      const y = p.y + (p.toY - p.y) * k;
      const dx = p.toX - p.x;
      const dy = p.toY - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      points.add(5, x - (dy / d) * swing, y + (dx / d) * swing, p.size * 2.6, p.color, p.alpha * Math.min(1, t * 5));
    }
    for (const s of this.sparks.items) {
      if (s.age >= s.life) continue;
      const t = s.age / s.life;
      const fade = s.float ? (1 - t) ** 1.5 : Math.sin(Math.PI * t) ** 1.4;
      points.add(5, s.x, s.y, s.size * 2.6, s.color, s.alpha * fade);
    }
  }
}
