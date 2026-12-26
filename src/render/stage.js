import { Spring, clamp, mix, smooth } from '../motion/spring.js';
import { Feel } from '../audio/feel.js';
import { LANE_COLORS, PALETTES } from '../look/registry.js';
import { Backdrop } from './backdrop.js';
import { Effects } from './effects.js';
import { Paths, linkNotes } from './paths.js';
import { Portrait } from './portrait.js';
import { Quality } from './quality.js';
import { Renderer } from './renderer.js';

const APPROACH = { easy: 2.5, normal: 1.9, hard: 1.4 };
const WHITE = [0.93, 0.95, 0.98];
const SLATE = [0.42, 0.47, 0.58];

export const hex = (code) => [1, 3, 5].map((i) => parseInt(code.slice(i, i + 2), 16) / 255);
const LINK_STEPS = 18;
const HOLD_STEPS = 26;
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const blendInto = (out, a, b, t) => {
  for (let i = 0; i < 3; i += 1) out[i] = mix(a[i], b[i], t);
  return out;
};

// Everything seen on the canvas. One continuous scene whose parts travel between screens.
export class Stage {
  constructor(canvas, settings, look) {
    this.settings = settings;
    this.look = look;
    this.renderer = new Renderer(canvas);
    this.backdrop = new Backdrop(this.renderer);
    this.renderer.onRestored = () => this.backdrop.restore();
    this.feel = new Feel();
    this.flow = 0;
    this.recolor();
    this.paths = new Paths();
    this.effects = new Effects();
    this.portrait = new Portrait(this.renderer);
    this.quality = new Quality(settings, () => this.resize());
    this.mode = 'menu';
    this.tintA = hex('#B8D4F5');
    this.tintB = hex('#C8B8EF');
    this.goalA = [...this.tintA];
    this.goalB = [...this.tintB];
    this.lanes = [0, 1, 2, 3].map(() => [0, 0, 0]);
    this.keys = [0, 1, 2, 3].map((i) => ({
      x: new Spring(0, { frequency: 1.5 - i * 0.02 }),
      y: new Spring(0, { frequency: 1.35 - Math.abs(i - 1.5) * 0.12, damping: 0.86 }),
      size: new Spring(0.9, { frequency: 1.4 }),
      alpha: new Spring(0, { frequency: 1.5 }),
      press: new Spring(0, { frequency: 11, damping: 0.62 }),
      light: new Spring(0, { frequency: 5 }),
      down: false,
      flash: 0,
      guide: 0,
      punch: new Spring(0, { frequency: 7, damping: 0.42 }),
      string: 0,
      mode: 2,
      dim: 0,
    }));
    this.stringAlpha = new Spring(0, { frequency: 1.1 });
    this.ribbon = new Spring(0, { frequency: 0.8 });
    this.curve = new Spring(0, { frequency: 0.55 });
    this.reveal = new Spring(0, { frequency: 0.42 });
    this.energy = new Spring(0, { frequency: 0.7 });
    this.hush = new Spring(0, { frequency: 1.4 });
    this.bass = new Spring(0, { frequency: 1.4, damping: 0.5 });
    this.labels = !matchMedia('(pointer: coarse)').matches;
    this.focusKey = -1;
    this.time = 0;
    this.point = { x: 0, y: 0 };
    this.shade = [0, 0, 0];
    this.catches = Array.from({ length: 12 }, () => ({ age: 9, life: 0.2, lane: 0, u: 1, strength: 0, glide: 0 }));
    this.nextCatch = 0;
    // One object, reused every frame, holds all an environment may know. See kit.js.
    this.hits = Array.from({ length: 8 }, () => ({ x: 0, y: 0, age: 9, strength: 0 }));
    this.nextHit = 0;
    this.scene = {
      time: 0, dt: 0, flow: 0, width: 1, height: 1, ratio: 1, field: { x: 0, y: 0, w: 0, h: 0 },
      level: 0, bass: 0, mid: 0, treble: 0, beat: 0, onset: 0, intensity: 0.2, build: 0, drop: 0, act: 0, progress: 0, combo: 0, hold: 0,
      hits: new Float32Array(32), tintA: this.tintA, tintB: this.tintB, accent: [1, 1, 1], density: 1, detail: 2, calm: false, presence: 1, energy: 0, focus: [0, 0],
    };
    this.grade = { intensity: 1, brightness: 1, dim: 0, hush: 0 };
    this.keyList = this.keys.map((_, i) => ({ tint: this.lanes[i], seed: i * 1.7 + 0.3 }));
    this.resize(true);
  }

  // Each lane keeps its own hue in every piece, so color alone can say which key comes next.
  recolor() {
    this.hues = LANE_COLORS[this.settings.colors].colors.map(hex);
  }

  setEnvironment(id, instant = false) {
    return this.backdrop.set(id, instant);
  }

  get reduced() {
    return this.settings.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  resize(instant = false) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.width = width;
    this.height = height;
    this.ratio = Math.min(window.devicePixelRatio || 1, this.quality.tier.ratio);
    this.effects.density = this.quality.tier.particles * (this.reduced ? 0.3 : 1);
    this.renderer.resize(width, height, this.ratio);
    const { detail, env, every } = this.quality.tier;
    this.backdrop.tune(detail, env * this.quality.ease, this.settings.still ? 0 : every);
    this.backdrop.resize();
    this.arrange(instant);
  }

  // Where each part of the scene belongs in the current mode.
  arrange(instant = false) {
    const { width: W, height: H, mode } = this;
    const narrow = W < 760 && W < H * 1.2;
    const flat = !narrow && H < 520;
    const css = getComputedStyle(document.documentElement);
    const inset = parseFloat(css.getPropertyValue('--safe-bottom')) || 0;
    const play = mode === 'play';
    const pitch = Math.min(narrow ? (W - 20) / 4 : 172, (W - 20) / 4, H * 0.27);
    const height = clamp(H * (narrow ? 0.135 : 0.125), 62, narrow ? 112 : 104);
    const depth = clamp(height * 0.15, 9, 15);
    const floor = narrow ? 30 + inset : clamp(H * 0.07, 26, 62);
    const rest = H - floor - depth - height / 2;
    this.noteSize = clamp(pitch * 0.42, 50, 70);
    this.ringSize = this.noteSize * 0.32;
    this.board = { pitch, width: pitch * (narrow ? 0.88 : 0.855), height, depth, y: rest };
    const menuY = H * (narrow ? 0.73 : 0.76);
    this.keys.forEach((k, i) => {
      const shrink = play ? 1 : mode === 'menu' ? 0.88 : 0.86;
      const target = {
        x: W / 2 + (i - 1.5) * pitch * shrink,
        y: play ? rest : mode === 'menu' ? menuY : H + height * 1.4,
        size: shrink,
        alpha: play || mode === 'menu' ? 1 : 0,
      };
      for (const name of Object.keys(target)) {
        if (instant) k[name].snap(target[name]);
        else k[name].to(target[name]);
      }
      if (instant && mode === 'menu') {
        k.alpha.snap(0);
        k.y.snap(menuY + 46);
        k.alpha.to(1);
        k.y.to(menuY);
      }
    });
    const contact = rest - height / 2 - clamp(H * 0.05, 30, 46);
    this.contact = contact;
    this.paths.layout({ centerX: W / 2, pitch, top: Math.max(H * 0.115, 74), bottom: contact, ring: this.ringSize });
    const ring = {
      menu: { x: W / 2, y: H * 0.40, radius: Math.min(W, H) * 0.30, alpha: 0 },
      library: narrow && H < 720 ? { x: W / 2, y: H * 0.172, radius: H * 0.125, alpha: 0.95 } : narrow ? { x: W / 2, y: H * 0.205, radius: Math.min(W * 0.36, H * 0.15), alpha: 0.95 }
        : flat ? { x: W * 0.71, y: H * 0.36, radius: H * 0.3, alpha: 1 } : { x: W * 0.71, y: H * 0.455, radius: Math.min(W * 0.24, H * 0.36), alpha: 1 },
      play: { x: W / 2, y: mix(this.paths.top, contact, 0.5), radius: Math.min(W * 0.6, (contact - this.paths.top) * 0.55), alpha: 0.1 },
      results: narrow ? { x: W / 2, y: H * 0.235, radius: Math.min(W * 0.40, H * 0.175), alpha: 1 }
        : { x: W * 0.69, y: H * 0.48, radius: Math.min(W * 0.265, H * 0.40), alpha: 1 },
    }[mode];
    this.portrait.place(ring, instant);
  }

  setMode(mode) {
    this.mode = mode;
    const play = mode === 'play';
    this.stringAlpha.to(play ? 1 : 0);
    this.ribbon.to(mode === 'menu' ? 1 : 0);
    if (mode === 'menu') {
      this.reveal.to(1);
      this.curve.to(1);
    }
    this.portrait.spin.to(play ? 0 : 1);
    this.portrait.reveal.to(mode === 'menu' ? 0 : 1.02);
    if (mode === 'library') this.portrait.full.to(1);
    if (!play) this.energy.to(mode === 'results' ? 0.2 : 0.12);
    this.hush.to(0);
    this.arrange();
  }

  // The environment as a backdrop for a saved picture, drawn at the renderer's current size.
  paintSky(width, height, focus) {
    const { scene } = this;
    const { w } = scene.field;
    Object.assign(scene, { width, height, dt: 0 });
    scene.field.w = 0;
    scene.focus[0] = focus[0];
    scene.focus[1] = focus[1];
    this.backdrop.resize();
    this.backdrop.draw(scene, { ...this.grade, hush: 0, dim: 0 });
    scene.field.w = w;
  }

  setPalette(colors) {
    this.songColors = colors;
    const [a, b] = PALETTES.find((p) => p.id === this.look.palette)?.colors ?? colors;
    this.goalA = hex(a);
    this.goalB = hex(b);
  }

  beginSong(session) {
    this.session = session;
    this.approach = APPROACH[session.level] / this.settings.speed;
    this.links = linkNotes(session.notes);
    this.firstLink = 0;
    this.first = 0;
    this.shown = -3.5;
    this.pulseAt = 0;
    this.span = session.song.duration;
    this.portrait.clearLight();
    this.portrait.full.to(0);
    // The ring settles upright so a performance always starts at twelve o'clock.
    const turn = this.portrait.turn % (Math.PI * 2);
    this.portrait.turn = turn > Math.PI ? turn - Math.PI * 2 : turn;
    this.levelling = true;
    this.fadeIn = 0;
    this.missed = new Map();
    for (const c of this.catches) c.age = c.life;
    for (const k of this.keys) k.guide = 0;
  }

  endSong() {
    this.session = null;
    for (const k of this.keys) k.down = false;
  }

  laneAt(x, y) {
    if (y < this.height * 0.34) return -1;
    const reach = this.board.pitch * (this.keys[0].size.target);
    const lane = Math.floor((x - this.width / 2) / reach + 2);
    const edge = this.width < 760 ? 1 : 0;
    if (lane < -edge || lane > 3 + edge) return -1;
    return clamp(lane, 0, 3);
  }

  pressKey(lane, bright = 0.32) {
    const k = this.keys[lane];
    k.down = true;
    k.press.velocity += 16;
    k.flash = Math.max(k.flash, bright);
  }

  releaseKey(lane) {
    this.keys[lane].down = false;
  }

  target(lane) {
    return this.paths.at(lane, 1, { x: 0, y: 0 });
  }

  judged(event) {
    const k = this.keys[event.note?.lane ?? event.lane];
    if (event.type === 'hit') this.hit(event, k);
    else if (event.type === 'miss') {
      k.dim = 1;
      this.missed.set(event.index, this.time);
    } else if (event.type === 'holdEnd') {
      const p = this.target(event.note.lane);
      const color = this.lanes[event.note.lane];
      if (event.clean) {
        this.effects.ripple(p.x, p.y, { from: 16, to: 74, life: 0.8, alpha: 0.6, color });
        this.effects.burst(p.x, p.y, 12, blend(color, WHITE, 0.4), { speed: 60, up: 56, life: 1.3 });
      }
    }
  }

  hit({ note, grade }, k) {
    const calm = this.reduced;
    const p = this.target(note.lane);
    const color = this.lanes[note.lane];
    const bright = blend(color, WHITE, 0.45);
    const strength = { perfect: 1, great: 0.76, good: 0.52 }[grade];
    const combo = clamp(this.session.score.combo / 60);
    k.flash = strength * (calm ? 0.6 : 1);
    k.string = strength;
    k.guide = 0;
    if (!calm) k.punch.velocity += 9 * strength;
    const tone = this.session.song.melody[note.tones[0]];
    k.mode = tone ? 2 + (tone.midi % 3) : 2;
    const chord = note.partner >= 0;
    // The note itself is drawn into its ring from wherever it was, then falls into the key.
    const caught = this.catches[this.nextCatch];
    this.nextCatch = (this.nextCatch + 1) % this.catches.length;
    Object.assign(caught, { age: 0, lane: note.lane, u: clamp(1 - (note.time - this.shown) / this.approach, 0.8, 1.1), strength, glide: note.glide, hold: note.duration > 0 });
    this.effects.drop(p.x, p.y, k.y.value - 6, bright, strength);
    this.effects.ripple(p.x, p.y, {
      from: 20, to: (chord ? 58 : 46) + strength * 12 + combo * 8, life: 0.42 + 0.1 * strength, alpha: 0.3 + 0.55 * strength, color: bright, width: 1.15,
    });
    if (grade === 'perfect' && !calm) {
      this.effects.ripple(p.x, p.y, { from: 18, to: 78 + combo * 22, life: 0.62, alpha: 0.2 + 0.08 * combo, color, width: 0.6, delay: 0.04 });
      this.effects.burst(p.x, p.y, 8 + combo * 6, bright, { speed: 150, up: 46, life: 0.55 });
    }
    if (chord) {
      const other = this.session.notes[note.partner];
      if (!this.session.judge.isWaiting(other.index)) {
        const o = this.target(other.lane);
        this.effects.arc(o.x, o.y, p.x, p.y, blend(this.lanes[other.lane], bright, 0.5));
        this.portrait.swell.velocity += 5;
      }
    }
    this.portrait.swell.velocity += 1.6 * strength;
    const felt = this.hits[this.nextHit];
    this.nextHit = (this.nextHit + 1) % this.hits.length;
    Object.assign(felt, { x: p.x, y: p.y, age: 0, strength: grade === 'perfect' ? 1 : strength * 0.45 });
    const next = this.session.notes[note.index + 1];
    const until = next && next.time > note.time ? next.time : note.time + Math.max(note.duration, 0.4);
    this.portrait.light(note.time / this.span, Math.min(until, note.time + 2.5) / this.span, strength);
  }

  countPulse(left) {
    this.keys.forEach((k, i) => {
      k.flash = Math.max(k.flash, 0.16);
      const p = this.target(i);
      this.effects.ripple(p.x, p.y, { from: 34 + left * 6, to: 13, life: 0.5, alpha: 0.5, color: this.lanes[i], width: 0.7 });
    });
  }

  frame(dt, songTime) {
    const r = this.renderer;
    if (r.lost) return;
    this.time += dt;
    this.dt = dt;
    this.animate(dt);
    const { strips, points } = r;
    this.sense(dt, songTime);
    this.backdrop.draw(this.scene, this.grade);
    const tier = this.quality.tier;
    this.portrait.draw(this.time, this.tintA, this.tintB, tier.strands, this.mode === 'play' ? 0.9 : 1);
    if (this.backdrop.id === 'original') this.drawWaves(strips, tier);
    if (this.ribbon.value > 0.004) this.drawMenuRibbon(strips, points);
    if (this.stringAlpha.value > 0.004) this.drawStrings(strips, tier);
    if (this.stringAlpha.value > 0.004) this.drawTargets(points);
    if (this.session) this.drawMusic(songTime, strips, points);
    r.flushStrips();
    r.flushPoints();
    this.drawKeys();
    this.drawCatches(points, dt);
    this.effects.draw(points, strips);
    r.flushStrips();
    r.flushPoints();
  }

  // Gathers what the music and the player are doing into the scene the environment reads.
  sense(dt, songTime) {
    const { scene: s, feel, look, grade, session } = this;
    const calm = this.reduced;
    feel.update(dt, songTime, { react: look.react * (calm ? 0.35 : 1), cinematic: look.cinematic, playing: session?.phase === 'playing' && this.mode === 'play' });
    for (const name of ['level', 'bass', 'mid', 'treble', 'beat', 'onset', 'intensity', 'build', 'drop', 'act', 'progress']) s[name] = feel[name];
    if (calm) {
      s.beat = 0;
      s.onset = 0;
    }
    const pace = look.motion * (calm ? 0.12 : 1) * (0.75 + 0.5 * s.level + 0.35 * s.intensity + 0.9 * s.drop * s.level);
    this.flow += dt * pace;
    s.time = this.time % 4096;
    s.flow = this.flow;
    s.dt = dt;
    s.width = this.width;
    s.height = this.height;
    s.ratio = this.ratio;
    s.calm = calm;
    s.detail = this.quality.tier.detail;
    s.density = look.density * this.quality.tier.particles * (calm ? 0.4 : 1);
    const playing = this.stringAlpha.value;
    s.field.x = this.width / 2 - this.board.pitch * 2;
    s.field.y = this.paths.top;
    s.field.w = playing > 0.02 ? this.board.pitch * 4 : 0;
    s.field.h = this.height - this.paths.top;
    s.combo += (clamp((session?.score.combo ?? 0) / 100) - s.combo) * (1 - Math.exp(-dt * 2));
    s.hold += ((this.keys.some((k) => k.held) ? 1 : 0) - s.hold) * (1 - Math.exp(-dt * 6));
    this.hits.forEach((h, i) => {
      h.age += dt;
      s.hits[i * 4] = h.x;
      s.hits[i * 4 + 1] = h.y;
      s.hits[i * 4 + 2] = calm ? 9 : h.age;
      s.hits[i * 4 + 3] = h.strength * look.react;
    });
    for (let c = 0; c < 3; c += 1) s.accent[c] = mix(this.tintA[c], 1, 0.5);
    s.energy = this.energy.value;
    s.focus[0] = this.portrait.x.value;
    s.focus[1] = this.portrait.y.value;
    grade.intensity = look.intensity;
    grade.brightness = look.brightness;
    grade.hush = this.hush.value;
    grade.dim = this.settings.dim * playing;
  }

  animate(dt) {
    const ease = 1 - Math.exp(-dt * 2.6);
    for (let c = 0; c < 3; c += 1) {
      this.tintA[c] += (this.goalA[c] - this.tintA[c]) * ease;
      this.tintB[c] += (this.goalB[c] - this.tintB[c]) * ease;
    }
    for (let i = 0; i < 4; i += 1) {
      for (let c = 0; c < 3; c += 1) this.lanes[i][c] = mix(this.hues[i][c], mix(this.tintA[c], this.tintB[c], i / 3), 0.16);
    }
    for (const k of this.keys) {
      k.x.step(dt);
      k.y.step(dt);
      k.size.step(dt);
      k.alpha.step(dt);
      k.press.to(k.down ? 1 : 0).tune(k.down ? 11 : 5.2, k.down ? 0.72 : 0.6).step(dt);
      k.flash *= Math.exp(-dt * 7.5);
      k.punch.step(dt);
      k.light.to((k.down ? 0.34 : 0) + 0.3 * k.guide ** 2 + (k.held ? 0.34 + 0.05 * Math.sin(this.time * 9) : 0)).step(dt);
      k.string *= Math.exp(-dt * 5);
      k.dim *= Math.exp(-dt * 3);
    }
    for (const s of [this.stringAlpha, this.ribbon, this.curve, this.reveal, this.energy, this.hush, this.bass]) s.step(dt);
    if (this.levelling) {
      this.portrait.turn *= Math.exp(-dt * 2.4);
      if (Math.abs(this.portrait.turn) < 0.001) this.levelling = false;
    }
    this.portrait.update(dt);
    this.effects.update(dt);
  }

  // Slow horizontal currents that answer the accompaniment.
  drawWaves(strips, tier) {
    const { width: W, height: H } = this;
    const calm = this.reduced ? 0.25 : 1;
    const strength = (this.mode === 'play' ? 0.10 : 0.045) + 0.10 * this.energy.value;
    const steps = Math.min(72, Math.max(40, Math.round(W / 22)));
    for (let w = 0; w < tier.waves; w += 1) {
      const base = H * (0.20 + w * 0.105);
      const phase = this.time * (0.10 + w * 0.021) * calm + w * 1.9;
      const amp = H * (0.032 + 0.010 * w) * (1 + this.bass.value * 0.9 * calm + this.energy.value * 0.5);
      const color = blend(this.tintA, this.tintB, w / Math.max(tier.waves - 1, 1));
      strips.begin();
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const x = u * (W + 40) - 20;
        const y = base + amp * (Math.sin(u * (4.2 + w * 0.7) + phase) + 0.45 * Math.sin(u * (8.6 - w) - phase * 1.6));
        const edge = Math.sin(Math.PI * clamp(u)) ** 0.8;
        // Step back behind the playfield so notes keep their contrast.
        const quiet = this.mode === 'play' ? 0.12 + 0.88 * smooth(clamp((Math.abs(x - W / 2) / this.board.pitch - 1.6) / 2)) : 1;
        strips.point(x, y, 5, 0.5, color, strength * edge * quiet);
      }
      strips.end();
    }
  }

  menuCurve(u, out) {
    const { width: W, height: H } = this;
    const c = this.curve.value;
    const t = this.time * (this.reduced ? 0.15 : 1);
    const s = Math.sin(Math.PI * u);
    const y = Math.sin(u * 7.2 - t * 0.42) * 0.62 + Math.sin(u * 13.1 + t * 0.31) * 0.27 + Math.sin(u * 3.1 + t * 0.2) * 0.5;
    out.x = u * (W + 80) - 40;
    out.y = this.keys[0].y.value - this.board.height * 1.05 - H * 0.035 + y * c * s * Math.min(H * 0.066, W * 0.085, 60);
    return out;
  }

  // The menu's thread of light: a straight line that learns a tune.
  drawMenuRibbon(strips, points) {
    const alpha = this.ribbon.value;
    const steps = 96;
    for (let k = 0; k < 3; k += 1) {
      strips.begin();
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const p = this.menuCurve(u, this.point);
        const shown = clamp((this.reveal.value * 1.12 - u) * 14);
        const drift = k * (6 + 5 * Math.sin(u * 5 + this.time * 0.3 + k)) * this.curve.value;
        const color = blend(this.tintA, this.tintB, u);
        const edge = Math.sin(Math.PI * u) ** 0.6;
        strips.point(p.x, p.y + drift, k ? 5 : 11, k ? 0.45 : 0.85, color, alpha * shown * edge * (k ? 0.20 : 0.72));
      }
      strips.end();
    }
    for (let n = 0; n < 6; n += 1) {
      const u = ((this.time * 0.032 * (this.reduced ? 0.3 : 1) + n / 6) % 1);
      const p = this.menuCurve(u, this.point);
      const shown = clamp((this.reveal.value * 1.1 - u) * 10) * clamp((this.curve.value - 0.5) * 2.4);
      // A note drifting over a key makes it glow, as if remembering a tune.
      for (const k of this.keys) {
        const near = 1 - Math.abs(p.x - k.x.value) / 46;
        if (near > 0) k.flash = Math.max(k.flash, near * 0.34 * shown);
      }
      points.add(1, p.x, p.y, 36 + (n % 3) * 8, blend(this.tintA, this.tintB, u), alpha * shown * Math.sin(Math.PI * u) ** 0.5, 0.9);
    }
  }

  drawStrings(strips, tier) {
    const alpha = this.stringAlpha.value;
    const reduced = this.reduced;
    for (let lane = 0; lane < 4; lane += 1) {
      const k = this.keys[lane];
      const color = this.lanes[lane];
      const swing = reduced ? 0 : k.string * 4 * Math.cos(this.time * 78);
      strips.begin();
      for (let i = 0; i <= tier.steps; i += 1) {
        const u = (i / tier.steps) * this.paths.rim;
        const p = this.paths.at(lane, u, this.point);
        const shake = swing * Math.sin((Math.PI * u * k.mode) / this.paths.rim) * u;
        strips.point(p.x + shake, p.y, 4 + k.string * 5, 0.42 + k.string * 0.3, color, alpha * (0.10 + 0.14 * u + k.string * 0.35 * u) * smooth(clamp(u * 5)));
      }
      strips.end();
      this.drawGuide(strips, k, lane, color, alpha, swing);
      // A short filament carries the string from the contact ring into the key.
      const foot = k.y.value - (this.board.height / 2) * k.size.value;
      strips.begin();
      strips.point(k.x.value, this.contact + this.ringSize + 1, 4, 0.5 + k.guide * 0.4, color, alpha * (0.26 + k.flash * 0.6 + k.guide * 0.5));
      strips.point(k.x.value, foot + 2, 4, 0.5 + k.guide * 0.4, color, alpha * (0.12 + k.flash * 0.6 + k.guide * 0.5));
      strips.end();
    }
  }

  // Light runs down the string from the nearest note to its key, and up from the ring on a hit.
  drawGuide(strips, k, lane, color, alpha, swing) {
    const { rim } = this.paths;
    if (k.guide > 0.01 && k.guideFrom < rim) {
      strips.begin();
      for (let i = 0; i <= 8; i += 1) {
        const u = mix(k.guideFrom, rim, i / 8);
        const p = this.paths.at(lane, u, this.point);
        strips.point(p.x + swing * Math.sin((Math.PI * u * k.mode) / rim) * u, p.y, 7, 0.9, color, alpha * k.guide * 0.6);
      }
      strips.end();
    }
    if (k.flash > 0.36 && !this.reduced) {
      strips.begin();
      for (let i = 0; i <= 10; i += 1) {
        const t = i / 10;
        const p = this.paths.at(lane, mix(0.66, rim, t), this.point);
        strips.point(p.x, p.y, 34 * (0.5 + 0.5 * t), 0.2, color, alpha * (k.flash - 0.36) * t * t * 1.5);
      }
      strips.end();
    }
  }

  // A caught note snaps into its ring, swells once and is gone.
  drawCatches(points, dt) {
    for (const c of this.catches) {
      if (c.age >= c.life) continue;
      const t = c.age / c.life;
      const settle = 1 - (1 - Math.min(t / 0.3, 1)) ** 3;
      const p = this.paths.at(c.lane, mix(c.u, 1, settle), this.point);
      const swell = this.reduced ? 1 : 1 + 0.34 * c.strength * Math.sin(Math.PI * Math.min(t * 0.9, 1) * 0.6);
      const color = blendInto(this.shade, this.lanes[c.lane], WHITE, 0.35 + 0.4 * (1 - t));
      points.add(c.glide ? 4 : 1, p.x, p.y, this.noteSize * swell, color, (1 - t) ** 1.5, 1.8 * c.strength, -2);
      c.age += dt;
    }
  }

  drawTargets(points) {
    const alpha = this.stringAlpha.value;
    for (let lane = 0; lane < 4; lane += 1) {
      const k = this.keys[lane];
      const p = this.paths.at(lane, 1, this.point);
      const color = blend(this.lanes[lane], SLATE, k.dim * 0.8);
      points.add(3, p.x, p.y, this.noteSize * 0.76 * (1 + 0.16 * k.punch.value) + k.flash * 5, blend(color, WHITE, 0.25), alpha * (0.66 - k.dim * 0.3 + k.flash * 0.4 + k.guide * 0.3), 0.35);
    }
  }

  drawMusic(songTime, strips, points) {
    const { session, approach } = this;
    const { notes, judge, score, song } = session;
    const alpha = this.stringAlpha.value;
    const combo = clamp(score.combo / 60);
    this.shown = songTime;
    while (this.pulseAt < song.pulses.length && song.pulses[this.pulseAt][0] <= songTime) {
      const [, , velocity] = song.pulses[this.pulseAt];
      this.bass.velocity += (velocity / 100) * 2.2;
      this.energy.to(clamp((velocity - 28) / 90) * 0.55 + combo * 0.5);
      this.pulseAt += 1;
    }
    this.portrait.alpha.to(this.mode === 'play' ? 0.1 + combo * 0.06 : this.portrait.alpha.target);

    this.drawLinks(songTime, strips, alpha, combo);

    while (this.first < notes.length && notes[this.first].time + notes[this.first].duration < songTime - 1.2) this.first += 1;
    for (const k of this.keys) {
      k.held = false;
      k.ahead = 0;
    }
    let last = this.first;
    while (last < notes.length && notes[last].time < songTime + approach) last += 1;
    // Far notes first, so the nearest one is always on top.
    for (let i = last - 1; i >= this.first; i -= 1) {
      const note = notes[i];
      const waiting = judge.isWaiting(i);
      const holding = judge.isHolding(i);
      const missed = this.missed.get(i);
      if (!waiting && !holding && missed === undefined) continue;
      const color = this.lanes[note.lane];
      const u = 1 - (note.time - songTime) / approach;
      if (note.duration && (waiting || holding)) this.drawHold(note, songTime, holding, strips, points, color, alpha);
      if (holding) continue;
      let fade = smooth(clamp(u * 5)) * alpha;
      let tint = color;
      let sink = 0;
      if (missed !== undefined) {
        const t = (this.time - missed) / 0.45;
        if (t >= 1) {
          this.missed.delete(i);
          continue;
        }
        fade *= (1 - t) * 0.6;
        tint = blend(color, SLATE, 0.8);
        sink = 14 * t;
      }
      if (note.partner > i && missed === undefined) this.drawTie(note, notes[note.partner], u, strips, fade);
      const p = this.paths.at(note.lane, Math.min(u, 1.12), this.point);
      const near = clamp(u);
      // Drawn farthest first, so the last write is the note this key plays next.
      if (waiting) this.keys[note.lane].ahead = near;
      points.add(note.glide ? 4 : 1, p.x, p.y + sink, this.noteSize * (0.64 + 0.36 * near), tint, fade, 0.5 + 0.7 * near ** 3, this.labels ? note.lane : -1);
    }
    for (const k of this.keys) {
      const goal = smooth(clamp((k.ahead - 0.35) / 0.6));
      k.guide += (goal - k.guide) * (1 - Math.exp(-this.dt * (goal > k.guide ? 9 : 22)));
      k.guideFrom = k.ahead;
    }
  }

  // A light bar joins the notes of a chord so they read as one gesture.
  drawTie(a, b, u, strips, fade) {
    strips.begin();
    const color = blend(this.lanes[a.lane], this.lanes[b.lane], 0.5);
    for (let i = 0; i <= 12; i += 1) {
      const p = this.paths.at(mix(a.lane, b.lane, i / 12), Math.min(u, 1.12), this.point);
      strips.point(p.x, p.y, 8, 1.3, color, fade * 0.7);
    }
    strips.end();
  }

  drawHold(note, songTime, holding, strips, points, color, alpha) {
    const { approach } = this;
    const from = holding ? songTime : note.time;
    const to = note.time + note.duration;
    const u0 = Math.min(1 - (from - songTime) / approach, 1.1);
    const u1 = Math.max(1 - (to - songTime) / approach, 0.0);
    if (u0 <= u1) return;
    const k = this.keys[note.lane];
    if (holding) k.held = true;
    const breathe = holding && !this.reduced ? 1 : 0;
    strips.begin();
    for (let i = 0; i <= HOLD_STEPS; i += 1) {
      // Closer together near the far end, where the ribbon closes in a round cap.
      const u = mix(u1, u0, (i / HOLD_STEPS) ** 2);
      const p = this.paths.at(note.lane, u, this.point);
      const depth = 0.5 + 0.5 * clamp(u);
      const flow = 1 + breathe * 0.1 * Math.sin(u * 15 - this.time * 9);
      const cap = clamp(((u - u1) * (this.paths.bottom - this.paths.top)) / 9);
      const core = 9 * depth * flow * Math.sqrt(1 - (1 - cap) ** 2);
      strips.point(p.x, p.y, core + 12 * depth, core, color, alpha * (holding ? 0.9 : 0.58) * smooth(clamp(u * 5)));
    }
    strips.end(1);
    const tail = this.paths.at(note.lane, u1, this.point);
    if (u1 > 0.02) points.add(0, tail.x, tail.y, 26 * (0.5 + 0.5 * u1), color, alpha * 0.9 * smooth(clamp(u1 * 5)));
    if (holding) {
      const p = this.paths.at(note.lane, 1, this.point);
      points.add(note.glide ? 4 : 1, p.x, p.y, this.noteSize + 3 * Math.sin(this.time * 9), blend(color, WHITE, 0.3), alpha, 1.5, this.labels ? note.lane : -1);
      if (Math.random() < 0.22 * this.effects.density) {
        this.effects.mote(p.x + (Math.random() - 0.5) * 16, p.y, color, { vx: (Math.random() - 0.5) * 30, vy: -46 - Math.random() * 40, life: 1.1, size: 1.9, alpha: 0.7 });
      }
    }
  }

  // The thread through the upcoming notes: the shape of the tune before it is played.
  drawLinks(songTime, strips, alpha, combo) {
    const { links, approach } = this;
    while (this.firstLink < links.length && links[this.firstLink].start + links[this.firstLink].release < songTime) this.firstLink += 1;
    const strength = (0.24 + 0.12 * combo) * alpha;
    for (let n = this.firstLink; n < links.length; n += 1) {
      const link = links[n];
      const u0 = 1 - (link.start - songTime) / approach;
      const u1 = Math.min(1 - (link.end - songTime) / approach, 1);
      if (u0 <= 0) break;
      const hold = 1 - smooth(clamp((songTime - link.start) / link.release));
      const start = Math.min(u0, 1);
      const a = this.lanes[link.from];
      const b = this.lanes[link.to];
      strips.begin();
      for (let i = 0; i <= LINK_STEPS; i += 1) {
        const t = i / LINK_STEPS;
        const u = mix(start, u1, t);
        const bend = mix(t, smooth(t), 0.7);
        const p = this.paths.at(mix(link.from, link.to, bend), u, this.point);
        strips.point(p.x, p.y, 5, 0.5 + 0.35 * clamp(u), blendInto(this.shade, a, b, bend), strength * link.weight * hold * smooth(clamp(u * 4)));
      }
      strips.end();
    }
  }

  drawKeys() {
    const { board } = this;
    const bob = this.mode === 'menu' && !this.reduced ? 1 : 0;
    this.float = mix(this.float ?? 0, bob, 0.05);
    this.keys.forEach((k, i) => {
      const s = k.size.value;
      const out = this.keyList[i];
      out.x = k.x.value;
      out.y = k.y.value + this.float * 4 * Math.sin(this.time * 0.9 + i * 0.9);
      out.w = board.width * s;
      out.h = board.height * s;
      out.radius = Math.min(26, board.height * 0.27) * s;
      out.depth = board.depth * s;
      out.press = k.press.value;
      out.light = clamp(k.light.value + k.flash * 0.95, 0, 1.25);
      out.alpha = clamp(k.alpha.value);
      out.label = this.labels ? i : -1;
      out.scale = s;
      out.focus = this.focusKey === i ? 1 : 0;
    });
    this.renderer.drawKeys(this.keyList);
  }
}
