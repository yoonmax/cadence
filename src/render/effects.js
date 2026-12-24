// Fixed pools of short-lived light. Starting an effect never allocates, and a full pool
// recycles its oldest entry, so fast passages stay crisp instead of queueing up.

const pool = (size, make) => ({ items: Array.from({ length: size }, make), next: 0 });

function take(set) {
  const item = set.items[set.next];
  set.next = (set.next + 1) % set.items.length;
  item.age = 0;
  return item;
}

export class Effects {
  constructor() {
    this.ripples = pool(28, () => ({ age: 9, life: 1, color: [0, 0, 0] }));
    this.sparks = pool(220, () => ({ age: 9, life: 1, color: [0, 0, 0] }));
    this.drops = pool(16, () => ({ age: 9, life: 1, color: [0, 0, 0] }));
    this.arcs = pool(6, () => ({ age: 9, life: 1, color: [0, 0, 0] }));
    this.density = 1;
  }

  ripple(x, y, { from = 12, to = 80, life = 0.7, width = 0.9, alpha = 0.7, color, delay = 0 }) {
    Object.assign(take(this.ripples), { x, y, from, to, life, width, alpha, color, age: -delay });
  }

  drop(x, y, toY, color, alpha = 1) {
    Object.assign(take(this.drops), { x, y, toY, color, alpha, life: 0.2 });
  }

  arc(x1, y1, x2, y2, color) {
    Object.assign(take(this.arcs), { x1, y1, x2, y2, color, life: 0.6 });
  }

  burst(x, y, count, color, { speed = 90, up = 40, life = 0.9, size = 2.4 } = {}) {
    const n = Math.round(count * this.density);
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * Math.PI * 2 + Math.random() * 0.9;
      const v = speed * (0.35 + Math.random() * 0.65);
      Object.assign(take(this.sparks), {
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v * 0.7 - up, life: life * (0.6 + Math.random() * 0.5),
        size: size * (0.6 + Math.random() * 0.7), color, alpha: 0.9, float: 26,
      });
    }
  }

  mote(x, y, color, { vx = 0, vy = -8, life = 4, size = 2, alpha = 0.4 } = {}) {
    Object.assign(take(this.sparks), { x, y, vx, vy, life, size, color, alpha, float: 0 });
  }

  update(dt) {
    for (const set of [this.ripples, this.drops, this.arcs]) for (const e of set.items) if (e.age < e.life) e.age += dt;
    for (const s of this.sparks.items) {
      if (s.age >= s.life) continue;
      s.age += dt;
      const drag = s.float ? Math.exp(-3.2 * dt) : Math.exp(-0.2 * dt);
      s.vx *= drag;
      s.vy = s.vy * drag - s.float * dt * 0.6;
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
        strips.point(a.x1 + (a.x2 - a.x1) * u, a.y1 + (a.y2 - a.y1) * u - s * lift, 9, 0.8, a.color, (1 - t) ** 1.6 * (0.35 + 0.65 * s) * 0.9);
      }
      strips.end();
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
      const y = d.y + (d.toY - d.y) * t * t * (3 - 2 * t);
      points.add(0, d.x, y, 34 * (1 - t * 0.4), d.color, d.alpha * (1 - t) * 0.9);
      points.add(5, d.x, y, 11 * (1 - t * 0.5), d.color, d.alpha * (1 - t));
    }
    for (const s of this.sparks.items) {
      if (s.age >= s.life) continue;
      const t = s.age / s.life;
      const fade = s.float ? (1 - t) ** 1.5 : Math.sin(Math.PI * t) ** 1.4;
      points.add(5, s.x, s.y, s.size * 2.6, s.color, s.alpha * fade);
    }
  }
}
