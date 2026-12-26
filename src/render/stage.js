import { Spring, clamp, mix, smooth } from '../motion/spring.js';
import { Feel } from '../audio/feel.js';
import { LANE_COLORS, PALETTES } from '../look/registry.js';
import { Backdrop } from './backdrop.js';
import { Effects } from './effects.js';
import { CELEBRATION, celebrate, drawGhost, strike } from './hits.js';
import { GLIDE, HOLD, TAP } from './notes.js';
import { CirclePaths, Paths, glideLeans, laneAngle, linkNotes } from './paths.js';
import { Portrait } from './portrait.js';
import { Quality } from './quality.js';
import { Renderer } from './renderer.js';

const APPROACH = { easy: 2.5, normal: 1.9, hard: 1.4 };
const WHITE = [0.93, 0.95, 0.98];
const SLATE = [0.42, 0.47, 0.58];

export const hex = (code) => [1, 3, 5].map((i) => parseInt(code.slice(i, i + 2), 16) / 255);
const LINK_STEPS = 18;
const HOLD_STEPS = 26;
const UPRIGHT = Math.PI / 2;
const PAD_SPAN = 0.5;        // half the angle a pad of the circle covers
const TIER = { perfect: 2, great: 1, good: 0 };
const STRENGTH = { perfect: 1, great: 0.76, good: 0.52 };
const SOUNDS = ['level', 'bass', 'mid', 'treble', 'beat', 'onset', 'intensity', 'build', 'drop', 'act', 'progress'];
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
    this.hearing = { react: 1, cinematic: true, playing: false };
    this.flow = 0;
    this.motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
    this.recolor();
    this.strings = new Paths();
    this.circle = new CirclePaths();
    this.paths = this.strings;
    this.layout = 'lanes';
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
      turn: new Spring(UPRIGHT, { frequency: 1.3 }),
      press: new Spring(0, { frequency: 11, damping: 0.62 }),
      light: new Spring(0, { frequency: 5 }),
      jelly: new Spring(0, { frequency: 6, damping: 0.28 }),
      down: false,
      held: false,
      ahead: 0,
      flash: 0,
      guide: 0,
      guideFrom: 0,
      punch: new Spring(0, { frequency: 7, damping: 0.42 }),
      string: 0,
      mode: 2,
      dim: 0,
      age: 9,             // seconds since the last touch, and where on the key it landed
      touchX: 0,
      touchY: 0,
      waveAge: 9,
      waveAmp: 0,
      waveMode: 2,
    }));
    this.stringAlpha = new Spring(0, { frequency: 1.1 });
    this.ribbon = new Spring(0, { frequency: 0.8 });
    this.curve = new Spring(0, { frequency: 0.55 });
    this.reveal = new Spring(0, { frequency: 0.42 });
    this.energy = new Spring(0, { frequency: 0.7 });
    this.hush = new Spring(0, { frequency: 1.4 });
    this.bass = new Spring(0, { frequency: 1.4, damping: 0.5 });
    this.morph = new Spring(0, { frequency: 1.2 });    // 0 keys in a row, 1 pads round a circle
    this.vigour = new Spring(1, { frequency: 1 });     // what is left of the light in survival
    this.springs = [this.stringAlpha, this.ribbon, this.curve, this.reveal, this.energy, this.hush, this.bass, this.morph, this.vigour];
    this.labels = !matchMedia('(pointer: coarse)').matches;
    this.focusKey = -1;
    this.time = 0;
    this.dt = 0;
    this.shown = 0;
    this.point = { x: 0, y: 0 };
    this.way = { x: 0, y: 1 };
    this.shade = [0, 0, 0];
    this.tone = [0, 0, 0];
    this.bright = [0, 0, 0];
    this.missed = new Map();
    this.catches = Array.from({ length: 12 }, () => ({ age: 9, life: 0.2, lane: 0, u: 1, strength: 0, form: TAP, lean: 0 }));
    this.nextCatch = 0;
    this.struck = { x: 0, y: 0, keyX: 0, keyY: 0, color: null, bright: this.bright, grade: 'perfect', tier: 2, strength: 1, combo: 0, chord: false, calm: false, unit: 1, key: null };
    this.unit = 1;
    this.keyScale = 1;
    this.box = null;                 // the rectangle of a preview, while there is one
    this.ghost = null;
    this.dull = 0;
    this.sweep = { age: 9, passes: 0, keys: 0 };
    this.party = { x: 0, y: 0, radius: 0, age: 9, flawless: false, calm: false, colors: this.lanes };
    this.pad = { width: 200, height: 60, depth: 10, radius: 22, around: 300, inner: 260 };
    this.touched = { x: 0, y: 0, lane: -1, at: -1 };
    // One object, reused every frame, holds all an environment may know. See kit.js.
    this.hits = Array.from({ length: 8 }, () => ({ x: 0, y: 0, age: 9, strength: 0 }));
    this.nextHit = 0;
    this.scene = {
      time: 0, dt: 0, flow: 0, width: 1, height: 1, ratio: 1, field: { x: 0, y: 0, w: 0, h: 0 },
      level: 0, bass: 0, mid: 0, treble: 0, beat: 0, onset: 0, intensity: 0.2, build: 0, drop: 0, act: 0, progress: 0, combo: 0, hold: 0,
      hits: new Float32Array(32), tintA: this.tintA, tintB: this.tintB, accent: [1, 1, 1], density: 1, detail: 2, calm: false, presence: 1, energy: 0, focus: [0, 0],
    };
    this.grade = { intensity: 1, brightness: 1, dim: 0, hush: 0 };
    this.mirror = { texture: null, gain: 1, time: 0, lamp: new Float32Array(3) };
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
    return this.settings.reduced ?? this.motionQuery.matches;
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
    this.inset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')) || 0;
    this.arrange(instant);
  }

  // Where each part of the scene belongs in the current mode.
  arrange(instant = false) {
    if (this.box) {
      this.arrangeBox(instant);
      return;
    }
    const playing = this.mode === 'play';
    const round = playing && this.layout === 'circle';
    if (playing) this.paths = round ? this.circle : this.strings;
    this.unit = 1;
    this.keyScale = 1;
    this.arrangeRow(instant);
    if (round) this.arrangePulse(instant);
    else this.seat(0, instant);
  }

  // Bends the keys toward the circle, or lets them lie flat again.
  seat(bend, instant) {
    if (instant) this.morph.snap(bend);
    else this.morph.to(bend);
    if (bend) return;
    for (const k of this.keys) {
      if (instant) k.turn.snap(UPRIGHT);
      else k.turn.to(UPRIGHT);
    }
  }

  move(k, x, y, size, alpha, instant) {
    if (instant) {
      k.x.snap(x);
      k.y.snap(y);
      k.size.snap(size);
      k.alpha.snap(alpha);
      return;
    }
    k.x.to(x);
    k.y.to(y);
    k.size.to(size);
    k.alpha.to(alpha);
  }

  // Four keys in a row, with four strings above them.
  arrangeRow(instant) {
    const { width: W, height: H, mode } = this;
    const narrow = W < 760 && W < H * 1.2;
    const flat = !narrow && H < 520;
    const play = mode === 'play';
    const pitch = Math.min(narrow ? (W - 20) / 4 : 172, (W - 20) / 4, H * 0.27);
    const height = clamp(H * (narrow ? 0.135 : 0.125), 62, narrow ? 112 : 104);
    const depth = clamp(height * 0.15, 9, 15);
    const floor = narrow ? 30 + this.inset : clamp(H * 0.07, 26, 62);
    const rest = H - floor - depth - height / 2;
    this.noteSize = clamp(pitch * 0.42, 50, 70);
    this.ringSize = this.noteSize * 0.32;
    this.board = { pitch, width: pitch * (narrow ? 0.88 : 0.855), height, depth, y: rest };
    const menuY = H * (narrow ? 0.73 : 0.76);
    this.keys.forEach((k, i) => {
      const shrink = play ? 1 : mode === 'menu' ? 0.88 : 0.86;
      const x = W / 2 + (i - 1.5) * pitch * shrink;
      const y = play ? rest : mode === 'menu' ? menuY : H + height * 1.4;
      this.move(k, x, y, shrink, play || mode === 'menu' ? 1 : 0, instant);
      if (instant && mode === 'menu') {
        k.alpha.snap(0);
        k.y.snap(menuY + 46);
        k.alpha.to(1);
        k.y.to(menuY);
      }
    });
    const contact = rest - height / 2 - clamp(H * 0.05, 30, 46);
    this.contact = contact;
    const top = Math.max(H * 0.115, 74);
    this.strings.layout({ centerX: W / 2, pitch, top, bottom: contact, ring: this.ringSize });
    let ring;
    if (mode === 'menu') ring = { x: W / 2, y: H * 0.40, radius: Math.min(W, H) * 0.30, alpha: 0 };
    else if (mode === 'library') {
      if (narrow && H < 720) ring = { x: W / 2, y: H * 0.172, radius: H * 0.125, alpha: 0.95 };
      else if (narrow) ring = { x: W / 2, y: H * 0.205, radius: Math.min(W * 0.36, H * 0.15), alpha: 0.95 };
      else if (flat) ring = { x: W * 0.71, y: H * 0.36, radius: H * 0.3, alpha: 1 };
      else ring = { x: W * 0.71, y: H * 0.455, radius: Math.min(W * 0.24, H * 0.36), alpha: 1 };
    } else if (play) ring = { x: W / 2, y: mix(top, contact, 0.5), radius: Math.min(W * 0.6, (contact - top) * 0.55), alpha: 0.1 };
    else if (mode === 'results') {
      ring = narrow ? { x: W / 2, y: H * 0.235, radius: Math.min(W * 0.40, H * 0.175), alpha: 1 }
        : { x: W * 0.69, y: H * 0.48, radius: Math.min(W * 0.265, H * 0.40), alpha: 1 };
    } else ring = { x: W / 2, y: H * 0.45, radius: Math.min(W, H) * 0.34, alpha: 0 };    // screens that bring their own
    this.portrait.place(ring, instant);
  }

  // Pulse: the song's portrait in the middle, targets on a circle, the keys as pads outside it.
  arrangePulse(instant) {
    const { width: W, height: H } = this;
    const narrow = W < 760 && W < H * 1.2;
    const above = narrow ? 92 : H < 520 ? 52 : 80;
    const below = (narrow ? 20 : 14) + this.inset;
    const room = H - above - below;
    const outer = Math.min(W / 2 - 5, room / 2);
    // On a tall phone the circle sits low, where the thumbs are.
    const cy = above + outer + (room - outer * 2) * (narrow ? 0.72 : 0.5);
    this.arrangeCircle(W / 2, cy, outer, false, instant);
  }

  arrangeCircle(cx, cy, outer, small, instant) {
    const height = clamp(outer * 0.165, small ? 14 : 44, 66);
    const depth = clamp(height * 0.14, 3, 12);
    this.noteSize = clamp(outer * 0.18, small ? 18 : 42, 66);
    this.ringSize = this.noteSize * 0.32;
    const gap = this.ringSize + clamp(outer * 0.055, 6, 20);
    const radius = outer - height - depth - gap;
    const around = radius + gap + height / 2;
    const pad = this.pad;
    pad.width = around * PAD_SPAN * 2;
    pad.height = height;
    pad.depth = depth;
    pad.radius = height * 0.4;
    pad.around = around;
    pad.inner = radius + gap;
    this.unit = clamp(this.noteSize / 66, 0.35, 1);
    this.circle.layout({ centerX: cx, centerY: cy, radius, birth: radius * 0.14, ring: this.ringSize });
    this.contact = cy + radius;
    this.keys.forEach((k, i) => {
      const angle = laneAngle(i);
      this.move(k, cx + Math.cos(angle) * around, cy - Math.sin(angle) * around, 1, 1, instant);
      // The pad's underside faces out from the centre; turn there by the shorter way.
      let turn = -angle;
      while (turn - UPRIGHT > Math.PI) turn -= Math.PI * 2;
      while (turn - UPRIGHT < -Math.PI) turn += Math.PI * 2;
      if (instant) k.turn.snap(turn);
      else k.turn.to(turn);
    });
    this.seat(1, instant);
    this.heart = radius * 0.46;
    this.portrait.place({ x: cx, y: cy, radius: this.heart, alpha: 0.85 }, instant);
  }

  // The whole playfield, small, inside a rectangle of the canvas.
  arrangeBox(instant) {
    const { x, y, w, h } = this.box;
    const cx = x + w / 2;
    this.paths = this.layout === 'circle' ? this.circle : this.strings;
    if (this.layout === 'circle') {
      this.keyScale = 0.7;
      this.arrangeCircle(cx, y + h / 2, Math.min(w, h) / 2 - 4, true, instant);
      return;
    }
    const pitch = Math.max(Math.min(172, (w - 8) / 4, h * 0.3), 30);
    const height = clamp(h * 0.14, 22, 104);
    const depth = clamp(height * 0.15, 3, 15);
    const rest = y + h - depth - height / 2 - Math.max(6, h * 0.03);
    this.noteSize = clamp(pitch * 0.45, 20, 70);
    this.ringSize = this.noteSize * 0.32;
    this.board = { pitch, width: pitch * 0.86, height, depth, y: rest };
    this.unit = clamp(pitch / 172, 0.35, 1);
    this.keyScale = clamp(height / 100, 0.34, 1);
    this.contact = rest - height / 2 - clamp(h * 0.055, 10, 46);
    const top = y + Math.max(8, h * 0.05);
    this.strings.layout({ centerX: cx, pitch, top, bottom: this.contact, ring: this.ringSize });
    this.keys.forEach((k, i) => this.move(k, cx + (i - 1.5) * pitch, rest, 1, 1, instant));
    this.seat(0, instant);
    this.portrait.place({ x: cx, y: mix(top, this.contact, 0.5), radius: Math.min(w * 0.46, (this.contact - top) * 0.52), alpha: 0.12 }, instant);
  }

  setMode(mode) {
    if (this.box) this.closePreview();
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

  // The playfield laid out inside `field` {x, y, w, h} and driven by `session`: anything with
  // notes, judge, score, song and level. `update(pageMs)` or `time` on it says where the music
  // is, and whoever owns it passes its verdicts to judged(). Without a session the stage
  // plays a short phrase of its own. preview(null) puts the screen back.
  preview(field, session) {
    if (!field) {
      if (!this.box) return;
      this.closePreview();
      this.setMode(this.mode);
      return;
    }
    const fresh = !this.box;
    this.box = { x: field.x, y: field.y, w: field.w, h: field.h };
    const next = session ?? (this.session instanceof Demo ? this.session : new Demo(this));
    if (next !== this.session) this.beginSong(next);
    this.stringAlpha.to(1);
    this.ribbon.to(0);
    this.arrange(fresh);
    if (fresh) {
      for (const k of this.keys) {
        k.alpha.snap(0);
        k.alpha.to(1);
      }
    }
  }

  closePreview() {
    this.box = null;
    this.endSong();
    this.effects.clear();
    this.layout = 'lanes';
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
    this.layout = session.mode?.layout ?? 'lanes';
    this.approach = APPROACH[session.level] / this.settings.speed;
    this.from = session.first ?? 0;
    this.to = session.last ?? session.notes.length;
    this.links = linkNotes(this.from || this.to < session.notes.length ? session.notes.slice(this.from, this.to) : session.notes);
    this.leans = glideLeans(session.notes);
    this.firstLink = 0;
    this.first = this.from;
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
    this.missed.clear();
    this.effects.clear();
    this.party.age = 9;
    this.sweep.age = 9;
    this.dull = 0;
    this.vigour.snap(1);
    for (const c of this.catches) c.age = c.life;
    for (const k of this.keys) {
      k.guide = 0;
      k.waveAge = 9;
    }
    if (this.mode === 'play' && !this.box) this.arrange();
  }

  // Practice loops go back in time: everything that only ever moved forward starts over.
  rewind(session) {
    this.session = session;
    this.first = this.from = session.first ?? 0;
    this.to = session.last ?? session.notes.length;
    this.firstLink = 0;
    this.pulseAt = -1;
    this.shown = -Infinity;
    this.missed.clear();
    for (const c of this.catches) c.age = c.life;
    for (const k of this.keys) {
      k.guide = 0;
      k.held = false;
    }
    this.portrait.clearLight();
  }

  endSong() {
    this.session = null;
    this.ghost = null;
    this.dull = 0;
    this.vigour.to(1);
    for (const k of this.keys) k.down = false;
  }

  laneAt(x, y) {
    let lane;
    if (this.mode === 'play' && this.layout === 'circle') {
      const dx = x - this.circle.centerX;
      const dy = this.circle.centerY - y;
      if (Math.hypot(dx, dy) < this.circle.radius * 0.34) return -1;
      if (dx < 0) lane = dy >= 0 ? 0 : 1;
      else lane = dy < 0 ? 2 : 3;
    } else {
      if (y < this.height * 0.34) return -1;
      const reach = this.board.pitch * (this.keys[0].size.target);
      lane = Math.floor((x - this.width / 2) / reach + 2);
      const edge = this.width < 760 ? 1 : 0;
      if (lane < -edge || lane > 3 + edge) return -1;
      lane = clamp(lane, 0, 3);
    }
    // Remembered so the press that follows can light up from under the finger.
    const t = this.touched;
    t.x = x;
    t.y = y;
    t.lane = lane;
    t.at = this.time;
    return lane;
  }

  pressKey(lane, bright = 0.32) {
    const k = this.keys[lane];
    k.down = true;
    k.press.velocity += 16;
    k.flash = Math.max(k.flash, bright);
    const t = this.touched;
    const half = mix(this.board.height, this.pad.height, clamp(this.morph.value)) / 2;
    if (t.lane === lane && t.at === this.time) {
      const downX = Math.cos(k.turn.value);
      const downY = Math.sin(k.turn.value);
      const dx = t.x - k.x.value;
      const dy = t.y - k.y.value;
      k.touchX = dx * downY - dy * downX;
      k.touchY = clamp(dx * downX + dy * downY, -half, half);
      t.lane = -1;
    } else {
      // A key press lands where the string meets the key.
      k.touchX = 0;
      k.touchY = -half * 0.55;
    }
    k.age = this.reduced ? 9 : 0;
  }

  releaseKey(lane) {
    this.keys[lane].down = false;
  }

  target(lane) {
    return this.paths.at(lane, 1, { x: 0, y: 0 });
  }

  // Where a verdict reads well: beside the target in a row, toward the centre in a circle.
  verdict(lane) {
    const p = this.target(lane);
    if (this.paths !== this.circle) return { x: p.x + this.ringSize + 10, y: p.y };
    const out = this.paths.heading(lane, { x: 0, y: 0 });
    const back = this.ringSize + 30;
    return { x: p.x - out.x * back, y: p.y - out.y * back };
  }

  judged(event) {
    const k = this.keys[event.note?.lane ?? event.lane];
    if (event.type === 'hit') this.hit(event, k);
    else if (event.type === 'miss') {
      k.dim = 1;
      this.missed.set(event.index, this.time);
    } else if (event.type === 'holdEnd' && event.clean) this.held(event.note.lane, k);
  }

  // A hold carried to its end.
  held(lane, k) {
    const p = this.target(lane);
    const color = this.lanes[lane];
    if (this.look.hits !== 'light') {
      this.strikeAt(p, k, lane, 'great', false);
      return;
    }
    const u = this.unit;
    this.effects.ripple(p.x, p.y, { from: 16 * u, to: 74 * u, life: 0.8, alpha: 0.6, color });
    this.effects.burst(p.x, p.y, 12, blendInto(this.bright, color, WHITE, 0.4), { speed: 60 * u, up: 56 * u, life: 1.3 });
  }

  strikeAt(p, k, lane, grade, chord) {
    const s = this.struck;
    s.x = p.x;
    s.y = p.y;
    s.keyX = k.x.value;
    s.keyY = k.y.value - 6 * this.keyScale;
    s.color = this.lanes[lane];
    blendInto(this.bright, s.color, WHITE, 0.45);
    s.grade = grade;
    s.tier = TIER[grade];
    s.strength = STRENGTH[grade];
    s.combo = clamp((this.session?.score.combo ?? 0) / 60);
    s.chord = chord;
    s.calm = this.reduced;
    s.unit = this.unit;
    s.key = k;
    strike(this.effects, this.look.hits, s);
  }

  hit({ note, grade }, k) {
    const p = this.target(note.lane);
    const strength = STRENGTH[grade];
    k.flash = strength * (this.reduced ? 0.6 : 1);
    k.string = strength;
    k.guide = 0;
    if (!this.reduced) k.punch.velocity += 9 * strength;
    const tone = this.session.song.melody[note.tones[0]];
    k.mode = tone ? 2 + (tone.midi % 3) : 2;
    const chord = note.partner >= 0;
    // The note itself is drawn into its ring from wherever it was, then falls into the key.
    const caught = this.catches[this.nextCatch];
    this.nextCatch = (this.nextCatch + 1) % this.catches.length;
    caught.age = 0;
    caught.lane = note.lane;
    caught.u = clamp(1 - (note.time - this.shown) / this.approach, 0.8, 1.1);
    caught.strength = strength;
    caught.form = note.glide ? GLIDE : note.duration ? HOLD : TAP;
    caught.lean = this.leans[note.index];
    this.strikeAt(p, k, note.lane, grade, chord);
    if (chord) {
      const other = this.session.notes[note.partner];
      if (!this.session.judge.isWaiting(other.index)) {
        const color = blendInto(this.shade, this.lanes[other.lane], this.bright, 0.5);
        if (this.paths === this.circle) this.effects.sweep(this.paths, other.lane, note.lane, color);
        else {
          const o = this.target(other.lane);
          this.effects.arc(o.x, o.y, p.x, p.y, color);
        }
        this.portrait.swell.velocity += 5;
      }
    }
    this.portrait.swell.velocity += 1.6 * strength;
    this.feelAt(p.x, p.y, grade === 'perfect' ? 1 : strength * 0.45);
    const next = this.session.notes[note.index + 1];
    const until = next && next.time > note.time ? next.time : note.time + Math.max(note.duration, 0.4);
    this.portrait.light(note.time / this.span, Math.min(until, note.time + 2.5) / this.span, strength);
  }

  // Lets the environment know something happened here.
  feelAt(x, y, strength) {
    const felt = this.hits[this.nextHit];
    this.nextHit = (this.nextHit + 1) % this.hits.length;
    felt.x = x;
    felt.y = y;
    felt.age = 0;
    felt.strength = strength;
  }

  countPulse(left) {
    this.keys.forEach((k, i) => {
      k.flash = Math.max(k.flash, 0.16);
      const p = this.target(i);
      this.effects.ripple(p.x, p.y, { from: (34 + left * 6) * this.unit, to: 13 * this.unit, life: 0.5, alpha: 0.5, color: this.lanes[i], width: 0.7 });
    });
  }

  // A run of 25, 50, 100 and so on: light runs up the lanes, once, twice or three times.
  milestone(count) {
    this.sweep.age = 0;
    this.sweep.passes = count >= 100 ? 3 : count >= 50 ? 2 : 1;
    this.sweep.keys = 0;
    this.feelAt(this.paths.centerX, this.contact, 0.5);
    this.portrait.swell.velocity += 2 + this.sweep.passes;
    if (this.sweep.passes < 3 || this.reduced) return;
    const reach = this.paths === this.circle ? this.circle.radius * 1.35 : this.board.pitch * 2.25;
    const n = Math.round(36 * this.effects.density);
    for (let i = 0; i < n; i += 1) {
      const side = i % 2 ? 1 : -1;
      const x = this.paths.centerX + side * (reach + Math.random() * 70);
      this.effects.mote(x, this.contact - Math.random() * 260, this.lanes[i % 4], { vy: -20 - Math.random() * 50, vx: side * Math.random() * 14, life: 1.4 + Math.random(), size: 1.8, alpha: 0.6 });
    }
  }

  // A long run has ended: the lanes lose their light for a moment.
  broken() {
    this.dull = 1;
  }

  fullCombo() {
    this.cheer(false);
  }

  flawless() {
    this.cheer(true);
  }

  cheer(flawless) {
    this.party.age = 0;
    this.party.flawless = flawless;
    this.sweep.age = 0;
    this.sweep.passes = 1;
    this.sweep.keys = 0;
  }

  // ghost: a Ghost from game/replay.js, or null.
  setGhost(ghost) {
    this.ghost = ghost;
  }

  setHealth(value) {
    this.vigour.to(clamp(value));
  }

  frame(dt, songTime) {
    const r = this.renderer;
    if (r.lost) return;
    this.time += dt;
    this.dt = dt;
    const tier = this.quality.tier;
    r.dress(this.look.keys, this.look.notes, tier.detail);
    if (this.box) songTime = this.session.update ? this.session.update(performance.now()) : this.session.time ?? songTime;
    this.animate(dt);
    const { strips, points, notes } = r;
    this.sense(dt, songTime);
    this.backdrop.draw(this.scene, this.grade);
    const play = this.mode === 'play' || this.box;
    const lit = play ? this.vigour.value : 1;
    // Behind the lanes the ring is a whisper; at the heart of a circle it is drawn in full.
    const weight = !play ? 1 : this.paths === this.circle ? 1.25 : 0.9;
    this.portrait.draw(this.time, this.tintA, this.tintB, tier.strands, weight * (0.5 + 0.5 * lit), 0.3 + 0.7 * lit);
    if (this.backdrop.id === 'original' && !this.box) this.drawWaves(strips, tier);
    if (this.ribbon.value > 0.004) this.drawMenuRibbon(strips, notes);
    if (this.stringAlpha.value > 0.004) {
      this.drawStrings(strips, tier);
      this.drawTargets(points);
    }
    if (this.session) this.drawMusic(songTime, strips, points);
    r.flushStrips();
    r.flushPoints();
    r.flushNotes(this.time);
    this.drawKeys();
    this.drawCatches(notes, dt);
    this.effects.draw(points, strips);
    if (this.ghost && this.session) drawGhost(strips, this.ghost, songTime, this.paths, this.ringSize, this.reduced, this.point);
    if (this.party.age < CELEBRATION) this.drawParty(strips, points);
    r.flushStrips();
    r.flushNotes(this.time);
    r.flushPoints();
  }

  drawParty(strips, points) {
    const party = this.party;
    party.x = this.portrait.x.value;
    party.y = this.portrait.y.value;
    party.radius = clamp(this.portrait.radius.value * 0.86, 60, Math.min(this.width, this.height) * 0.38);
    party.calm = this.reduced;
    celebrate(strips, points, party);
  }

  // Gathers what the music and the player are doing into the scene the environment reads.
  sense(dt, songTime) {
    const { scene: s, feel, look, grade, session, hearing } = this;
    const calm = this.reduced;
    hearing.react = look.react * (calm ? 0.35 : 1);
    hearing.cinematic = look.cinematic;
    hearing.playing = session?.phase === 'playing' && this.mode === 'play';
    feel.update(dt, songTime, hearing);
    for (let i = 0; i < SOUNDS.length; i += 1) s[SOUNDS[i]] = feel[SOUNDS[i]];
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
    const { field } = s;
    const shown = playing > 0.02;
    if (this.box) {
      field.x = this.box.x;
      field.y = this.box.y;
      field.w = this.box.w;
      field.h = this.box.h;
    } else if (this.paths === this.circle) {
      const reach = this.circle.radius * 1.25;
      field.x = this.circle.centerX - reach;
      field.y = this.circle.centerY - reach;
      field.w = shown ? reach * 2 : 0;
      field.h = this.height - field.y;
    } else {
      field.x = this.width / 2 - this.board.pitch * 2;
      field.y = this.paths.top;
      field.w = shown ? this.board.pitch * 4 : 0;
      field.h = this.height - this.paths.top;
    }
    s.combo += (clamp((session?.score.combo ?? 0) / 100) - s.combo) * (1 - Math.exp(-dt * 2));
    const keys = this.keys;
    s.hold += ((keys[0].held || keys[1].held || keys[2].held || keys[3].held ? 1 : 0) - s.hold) * (1 - Math.exp(-dt * 6));
    for (let i = 0; i < this.hits.length; i += 1) {
      const h = this.hits[i];
      h.age += dt;
      s.hits[i * 4] = h.x;
      s.hits[i * 4 + 1] = h.y;
      s.hits[i * 4 + 2] = calm ? 9 : h.age;
      s.hits[i * 4 + 3] = h.strength * look.react;
    }
    for (let c = 0; c < 3; c += 1) s.accent[c] = mix(this.tintA[c], 1, 0.5);
    s.energy = this.energy.value;
    s.focus[0] = this.portrait.x.value;
    s.focus[1] = this.portrait.y.value;
    grade.intensity = look.intensity;
    grade.brightness = look.brightness;
    grade.hush = this.hush.value;
    grade.dim = this.settings.dim * (this.box ? 0 : playing);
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
      k.turn.step(dt);
      k.press.to(k.down ? 1 : 0).tune(k.down ? 11 : 5.2, k.down ? 0.72 : 0.6).step(dt);
      k.flash *= Math.exp(-dt * 7.5);
      k.punch.step(dt);
      k.jelly.step(dt);
      k.light.to((k.down ? 0.34 : 0) + 0.3 * k.guide ** 2 + (k.held ? 0.34 + 0.05 * Math.sin(this.time * 9) : 0)).step(dt);
      k.string *= Math.exp(-dt * 5);
      k.dim *= Math.exp(-dt * 3);
      k.age = Math.min(k.age + dt, 9);
      k.waveAge = Math.min(k.waveAge + dt, 9);
    }
    for (const s of this.springs) s.step(dt);
    this.dull *= Math.exp(-dt * 1.8);
    this.party.age += dt;
    this.step(dt);
    if (this.levelling) {
      this.portrait.turn *= Math.exp(-dt * 2.4);
      if (Math.abs(this.portrait.turn) < 0.001) this.levelling = false;
    }
    // In pulse the portrait is the heart of the field and swells with the music.
    if (this.paths === this.circle && (this.mode === 'play' || this.box)) {
      this.portrait.radius.to(this.heart * (this.reduced ? 1 : 1 + 0.12 * this.scene.level + 0.05 * clamp(this.bass.value, -1, 1)));
    }
    this.portrait.update(dt);
    this.effects.update(dt);
  }

  // The keys answer a milestone one after another, like a rolled chord.
  step(dt) {
    const sweep = this.sweep;
    if (sweep.age > 3) return;
    sweep.age += dt;
    while (sweep.keys < 4 && sweep.age > sweep.keys * 0.06) {
      const k = this.keys[sweep.keys];
      k.flash = Math.max(k.flash, 0.24 + 0.1 * sweep.passes);
      sweep.keys += 1;
    }
  }

  // Slow horizontal currents that answer the accompaniment.
  drawWaves(strips, tier) {
    const { width: W, height: H } = this;
    const calm = this.reduced ? 0.25 : 1;
    const strength = (this.mode === 'play' ? 0.10 : 0.045) + 0.10 * this.energy.value;
    const steps = Math.min(72, Math.max(40, Math.round(W / 22)));
    // Waves step back behind the playfield so notes keep their contrast.
    const half = this.paths === this.circle ? this.circle.radius * 0.8 : this.board.pitch;
    for (let w = 0; w < tier.waves; w += 1) {
      const base = H * (0.20 + w * 0.105);
      const phase = this.time * (0.10 + w * 0.021) * calm + w * 1.9;
      const amp = H * (0.032 + 0.010 * w) * (1 + this.bass.value * 0.9 * calm + this.energy.value * 0.5);
      const color = blendInto(this.shade, this.tintA, this.tintB, w / Math.max(tier.waves - 1, 1));
      strips.begin();
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const x = u * (W + 40) - 20;
        const y = base + amp * (Math.sin(u * (4.2 + w * 0.7) + phase) + 0.45 * Math.sin(u * (8.6 - w) - phase * 1.6));
        const edge = Math.sin(Math.PI * clamp(u)) ** 0.8;
        const quiet = this.mode === 'play' ? 0.12 + 0.88 * smooth(clamp((Math.abs(x - W / 2) / half - 1.6) / 2)) : 1;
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
  drawMenuRibbon(strips, notes) {
    const alpha = this.ribbon.value;
    const steps = 96;
    for (let k = 0; k < 3; k += 1) {
      strips.begin();
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const p = this.menuCurve(u, this.point);
        const shown = clamp((this.reveal.value * 1.12 - u) * 14);
        const drift = k * (6 + 5 * Math.sin(u * 5 + this.time * 0.3 + k)) * this.curve.value;
        const color = blendInto(this.shade, this.tintA, this.tintB, u);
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
      notes.add(p.x, p.y, 36 + (n % 3) * 8, blendInto(this.shade, this.tintA, this.tintB, u), alpha * shown * Math.sin(Math.PI * u) ** 0.5, 0.9);
    }
  }

  // The lanes, in whichever of five ways, with what the keys are doing to them.
  drawStrings(strips, tier) {
    const style = this.look.lanes;
    const lit = this.vigour.value;
    const alpha = this.stringAlpha.value * (0.22 + 0.78 * lit) * (1 - 0.6 * this.dull);
    const wide = 0.5 + 0.5 * lit;
    const reduced = this.reduced;
    const { paths, effects } = this;
    for (let lane = 0; lane < 4; lane += 1) {
      const k = this.keys[lane];
      const color = this.lanes[lane];
      const swing = reduced ? 0 : k.string * 4 * Math.cos(this.time * 78) * this.unit;
      if (style === 'strings') {
        const side = paths.across(lane, this.way);
        strips.begin();
        for (let i = 0; i <= tier.steps; i += 1) {
          const u = (i / tier.steps) * paths.rim;
          const p = effects.warp(paths.at(lane, u, this.point));
          const shake = swing * Math.sin((Math.PI * u * k.mode) / paths.rim) * u;
          strips.point(p.x + side.x * shake, p.y + side.y * shake, (4 + k.string * 5) * wide, (0.42 + k.string * 0.3) * wide, color, alpha * (0.10 + 0.14 * u + k.string * 0.35 * u) * smooth(clamp(u * 5)));
        }
        strips.end();
      } else if (style === 'beams') this.drawBeam(strips, lane, k, color, alpha, wide);
      else if (style === 'rails') this.drawRails(strips, tier, lane, k, color, alpha, wide);
      else if (style === 'dots') this.drawDots(lane, k, color, alpha, wide);
      if (k.waveAge < 0.7) this.drawStanding(strips, lane, k, color, alpha);
      if (this.sweep.age < 1.6) this.drawSweep(strips, lane, color, alpha);
      if (style === 'bare') continue;
      this.drawGuide(strips, k, lane, color, alpha, swing);
      // A short filament carries the string from the contact ring into the key.
      const lift = alpha * (0.26 + k.flash * 0.6 + k.guide * 0.5);
      const foot = alpha * (0.12 + k.flash * 0.6 + k.guide * 0.5);
      strips.begin();
      if (paths === this.circle) {
        const out = paths.heading(lane, this.way);
        const near = paths.radius + this.ringSize + 1;
        const far = this.pad.inner + 2;
        strips.point(paths.centerX + out.x * near, paths.centerY + out.y * near, 4, 0.5 + k.guide * 0.4, color, lift);
        strips.point(paths.centerX + out.x * far, paths.centerY + out.y * far, 4, 0.5 + k.guide * 0.4, color, foot);
      } else {
        const end = k.y.value - (this.board.height / 2) * k.size.value;
        strips.point(k.x.value, this.contact + this.ringSize + 1, 4, 0.5 + k.guide * 0.4, color, lift);
        strips.point(k.x.value, end + 2, 4, 0.5 + k.guide * 0.4, color, foot);
      }
      strips.end();
    }
  }

  // A soft column of light filling the lane.
  drawBeam(strips, lane, k, color, alpha, wide) {
    const { paths } = this;
    const round = paths === this.circle;
    const full = (round ? this.noteSize * 0.8 : this.board.pitch * 0.42) * wide;
    strips.begin();
    for (let i = 0; i <= 18; i += 1) {
      const u = (i / 18) * paths.rim;
      const p = this.effects.warp(paths.at(lane, u, this.point));
      const reach = full * (round ? 0.25 + 0.75 * u : 0.76 + 0.24 * u);
      // The column sinks into its target rather than stopping short of it.
      const end = smooth(clamp((1 - i / 18) * 5));
      strips.point(p.x, p.y, reach, -2, color, alpha * (0.22 + 0.58 * u + k.string * 0.9 * u) * smooth(clamp(u * 3)) * (0.12 + 0.88 * end));
    }
    strips.end();
  }

  // Two fine edges to each lane.
  drawRails(strips, tier, lane, k, color, alpha, wide) {
    const { paths } = this;
    const off = paths === this.circle ? 0.13 : 0.39;
    const steps = Math.min(tier.steps, 20);
    for (let side = -1; side <= 1; side += 2) {
      strips.begin();
      for (let i = 0; i <= steps; i += 1) {
        const u = (i / steps) * paths.rim;
        const p = this.effects.warp(paths.at(lane + side * off, u, this.point));
        strips.point(p.x, p.y, (3.5 + k.string * 4) * wide, 0.45 * wide, color, alpha * (0.07 + 0.16 * u + k.string * 0.45 * u) * smooth(clamp(u * 5)));
      }
      strips.end();
    }
  }

  // A row of small lights drifting toward the target.
  drawDots(lane, k, color, alpha, wide) {
    const { paths } = this;
    const count = paths === this.circle ? 8 : 14;
    const drift = this.reduced ? 0.5 : (this.time * 0.5) % 1;
    for (let i = 0; i < count; i += 1) {
      const u = ((i + drift) / count) * paths.rim;
      const p = this.effects.warp(paths.at(lane, u, this.point));
      this.renderer.points.add(5, p.x, p.y, (4 + 4 * u + k.string * 4) * wide * (0.5 + 0.5 * this.unit), color, alpha * (0.14 + 0.5 * u + k.string * 0.5) * smooth(clamp(u * 4)));
    }
  }

  // The standing wave a resonance leaves on a lane.
  drawStanding(strips, lane, k, color, alpha) {
    const { paths } = this;
    const side = paths.across(lane, this.way);
    const fade = Math.exp(-k.waveAge * 5);
    const swing = k.waveAmp * fade * (0.55 + 0.45 * Math.cos(k.waveAge * 34));
    for (let s = -1; s <= 1; s += 2) {
      strips.begin();
      for (let i = 0; i <= 40; i += 1) {
        const t = i / 40;
        const u = (0.3 + 0.7 * t) * paths.rim;
        const p = paths.at(lane, u, this.point);
        const bend = s * swing * Math.sin(Math.PI * k.waveMode * t) * Math.sin(Math.PI * Math.min(t * 0.92 + 0.04, 1)) ** 0.3;
        strips.point(p.x + side.x * bend, p.y + side.y * bend, 5, 0.55, color, alpha * fade * t * 0.9);
      }
      strips.end();
    }
  }

  drawSweep(strips, lane, color, alpha) {
    const { paths, sweep } = this;
    const calm = this.reduced;
    for (let pass = 0; pass < sweep.passes; pass += 1) {
      const t = (sweep.age - pass * 0.2 - lane * 0.03) / 0.85;
      if (t <= 0 || t >= 1) continue;
      const head = calm ? 0.7 : 1 - smooth(t);
      const glow = Math.sin(Math.PI * t) * 0.8;
      strips.begin();
      for (let i = 0; i <= 12; i += 1) {
        const s = i / 12;
        const u = clamp(head + (s - 0.5) * 0.34, 0, 1) * paths.rim;
        const p = paths.at(lane, u, this.point);
        strips.point(p.x, p.y, 12 * this.unit + 2, 0.8, color, alpha * glow * Math.sin(Math.PI * s) ** 1.4);
      }
      strips.end();
    }
  }

  // Light runs down the string from the nearest note to its key, and up from the ring on a hit.
  drawGuide(strips, k, lane, color, alpha, swing) {
    const { paths } = this;
    const { rim } = paths;
    const side = paths.across(lane, this.way);
    if (k.guide > 0.01 && k.guideFrom < rim) {
      strips.begin();
      for (let i = 0; i <= 8; i += 1) {
        const u = mix(k.guideFrom, rim, i / 8);
        const p = paths.at(lane, u, this.point);
        const shake = swing * Math.sin((Math.PI * u * k.mode) / rim) * u;
        strips.point(p.x + side.x * shake, p.y + side.y * shake, 7, 0.9, color, alpha * k.guide * 0.6);
      }
      strips.end();
    }
    if (k.flash > 0.36 && !this.reduced) {
      strips.begin();
      for (let i = 0; i <= 10; i += 1) {
        const t = i / 10;
        const p = paths.at(lane, mix(0.66, rim, t), this.point);
        strips.point(p.x, p.y, 34 * this.unit * (0.5 + 0.5 * t), 0.2, color, alpha * (k.flash - 0.36) * t * t * 1.5);
      }
      strips.end();
    }
  }

  // A caught note snaps into its ring, swells once and is gone.
  drawCatches(notes, dt) {
    for (const c of this.catches) {
      if (c.age >= c.life) continue;
      const t = c.age / c.life;
      const settle = 1 - (1 - Math.min(t / 0.3, 1)) ** 3;
      const p = this.paths.at(c.lane, mix(c.u, 1, settle), this.point);
      const way = this.paths.heading(c.lane, this.way);
      const swell = this.reduced ? 1 : 1 + 0.34 * c.strength * Math.sin(Math.PI * Math.min(t * 0.9, 1) * 0.6);
      const color = blendInto(this.shade, this.lanes[c.lane], WHITE, 0.35 + 0.4 * (1 - t));
      notes.add(p.x, p.y, this.noteSize * swell, color, (1 - t) ** 1.5, 1.8 * c.strength, -2, c.form, c.lean, way.x, way.y);
      c.age += dt;
    }
  }

  drawTargets(points) {
    const alpha = this.stringAlpha.value * (0.4 + 0.6 * this.vigour.value);
    // Round targets breathe on the beat.
    const breath = this.paths === this.circle ? 0.1 * this.scene.beat : 0;
    for (let lane = 0; lane < 4; lane += 1) {
      const k = this.keys[lane];
      const p = this.effects.warp(this.paths.at(lane, 1, this.point));
      const color = blendInto(this.tone, blendInto(this.tone, this.lanes[lane], SLATE, Math.max(k.dim, this.dull * 0.7) * 0.8), WHITE, 0.25);
      points.add(3, p.x, p.y, this.noteSize * 0.76 * (1 + 0.16 * k.punch.value + breath) + k.flash * 5 * this.unit, color, alpha * (0.66 - k.dim * 0.3 + k.flash * 0.4 + k.guide * 0.3 + breath), 0.35);
    }
  }

  drawMusic(songTime, strips, points) {
    const { session, approach } = this;
    const { notes, judge, score, song } = session;
    const { notes: batch } = this.renderer;
    const alpha = this.stringAlpha.value;
    const combo = clamp(score.combo / 60);
    // Time only runs backwards after a resume or a loop: walk the cursors again.
    if (songTime < this.shown - 0.001 || this.pulseAt < 0) {
      this.first = this.from;
      this.firstLink = 0;
      this.pulseAt = 0;
      while (this.pulseAt < song.pulses.length && song.pulses[this.pulseAt][0] <= songTime) this.pulseAt += 1;
    }
    this.shown = songTime;
    while (this.pulseAt < song.pulses.length && song.pulses[this.pulseAt][0] <= songTime) {
      const velocity = song.pulses[this.pulseAt][2];
      this.bass.velocity += (velocity / 100) * 2.2;
      if (this.paths === this.circle && !this.reduced) this.portrait.swell.velocity += velocity / 90;
      this.energy.to(clamp((velocity - 28) / 90) * 0.55 + combo * 0.5);
      this.pulseAt += 1;
    }
    if (this.mode === 'play') this.portrait.alpha.to(this.paths === this.circle ? 0.8 + combo * 0.2 : 0.1 + combo * 0.06);

    this.drawLinks(songTime, strips, alpha, combo);

    while (this.first < this.to && notes[this.first].time + notes[this.first].duration < songTime - 1.2) this.first += 1;
    for (const k of this.keys) {
      k.held = false;
      k.ahead = 0;
    }
    let last = this.first;
    while (last < this.to && notes[last].time < songTime + approach) last += 1;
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
        tint = blendInto(this.tone, color, SLATE, 0.8);
        sink = 14 * t * this.unit;
      }
      if (note.partner > i && missed === undefined) this.drawTie(note, notes[note.partner], u, strips, fade);
      const p = this.paths.at(note.lane, Math.min(u, 1.12), this.point);
      const way = this.paths.heading(note.lane, this.way);
      const near = clamp(u);
      // Drawn farthest first, so the last write is the note this key plays next.
      if (waiting) this.keys[note.lane].ahead = near;
      batch.add(p.x + way.x * sink, p.y + way.y * sink, this.noteSize * (0.64 + 0.36 * near), tint, fade, 0.5 + 0.7 * near ** 3, this.labels ? note.lane : -1,
        note.glide ? GLIDE : note.duration ? HOLD : TAP, this.leans[i], way.x, way.y);
    }
    for (const k of this.keys) {
      const goal = smooth(clamp((k.ahead - 0.35) / 0.6));
      k.guide += (goal - k.guide) * (1 - Math.exp(-this.dt * (goal > k.guide ? 9 : 22)));
      k.guideFrom = k.ahead;
    }
  }

  // A light bar joins the notes of a chord so they read as one gesture.
  drawTie(a, b, u, strips, fade) {
    const { paths } = this;
    strips.begin();
    const color = blendInto(this.shade, this.lanes[a.lane], this.lanes[b.lane], 0.5);
    const reach = Math.min(u, 1.12);
    const steps = paths === this.circle ? 32 : 12;
    for (let i = 0; i <= steps; i += 1) {
      const p = paths.at(paths.between(a.lane, b.lane, i / steps), reach, this.point);
      strips.point(p.x, p.y, 8, 1.3, color, fade * 0.7);
    }
    strips.end();
  }

  // The length of a hold, drawn behind its head in the chosen trail.
  drawHold(note, songTime, holding, strips, points, color, alpha) {
    const { approach, paths, unit } = this;
    const from = holding ? songTime : note.time;
    const to = note.time + note.duration;
    const u0 = Math.min(1 - (from - songTime) / approach, 1.1);
    const u1 = Math.max(1 - (to - songTime) / approach, 0.0);
    if (u0 <= u1) return;
    const k = this.keys[note.lane];
    if (holding) k.held = true;
    const style = this.look.trail;
    if (style === 'beam') this.trailBeam(strips, note.lane, u0, u1, holding, color, alpha);
    else if (style === 'thread') this.trailThread(strips, points, note.lane, u0, u1, holding, color, alpha);
    else if (style === 'silk') this.trailSilk(strips, note.lane, u0, u1, holding, color, alpha);
    else this.trailRibbon(strips, note.lane, u0, u1, holding, color, alpha);
    const tail = paths.at(note.lane, u1, this.point);
    if (u1 > 0.02) points.add(0, tail.x, tail.y, 26 * (0.5 + 0.5 * u1) * unit, color, alpha * 0.9 * smooth(clamp(u1 * 5)));
    if (holding) {
      const p = paths.at(note.lane, 1, this.point);
      const way = paths.heading(note.lane, this.way);
      this.renderer.notes.add(p.x, p.y, this.noteSize + 3 * Math.sin(this.time * 9) * unit, blendInto(this.tone, color, WHITE, 0.3), alpha, 1.5,
        this.labels ? note.lane : -1, note.glide ? GLIDE : HOLD, 0, way.x, way.y);
      if (Math.random() < 0.22 * this.effects.density) {
        this.effects.mote(p.x + (Math.random() - 0.5) * 16 * unit, p.y, color, { vx: (Math.random() - 0.5) * 30, vy: -46 - Math.random() * 40, life: 1.1, size: 1.9, alpha: 0.7 });
      }
    }
  }

  // The original: a hollow ribbon that closes in a round cap.
  trailRibbon(strips, lane, u0, u1, holding, color, alpha) {
    const { paths } = this;
    const breathe = holding && !this.reduced ? 1 : 0;
    const size = 0.3 + 0.7 * this.unit;
    strips.begin();
    for (let i = 0; i <= HOLD_STEPS; i += 1) {
      // Closer together near the far end, where the ribbon closes in a round cap.
      const u = mix(u1, u0, (i / HOLD_STEPS) ** 2);
      const p = paths.at(lane, u, this.point);
      const depth = (0.5 + 0.5 * clamp(u)) * size;
      const flow = 1 + breathe * 0.1 * Math.sin(u * 15 - this.time * 9);
      const cap = clamp(((u - u1) * paths.length) / 9);
      const core = 9 * depth * flow * Math.sqrt(1 - (1 - cap) ** 2);
      strips.point(p.x, p.y, core + 12 * depth, core, color, alpha * (holding ? 0.9 : 0.58) * smooth(clamp(u * 5)));
    }
    strips.end(1);
  }

  // A solid bar of light with bright edges and a flat end.
  trailBeam(strips, lane, u0, u1, holding, color, alpha) {
    const { paths } = this;
    const side = paths.across(lane, this.way);
    const size = 0.3 + 0.7 * this.unit;
    const strength = alpha * (holding ? 1 : 0.7);
    for (let edge = -1; edge <= 1; edge += 1) {
      strips.begin();
      for (let i = 0; i <= 16; i += 1) {
        const u = mix(u1, u0, i / 16);
        const p = paths.at(lane, u, this.point);
        const half = 11.5 * (0.5 + 0.5 * clamp(u)) * size;
        const x = p.x + side.x * edge * half;
        const y = p.y + side.y * edge * half;
        const a = strength * smooth(clamp(u * 5));
        if (edge) strips.point(x, y, 3.5, 0.6, color, a);
        else strips.point(x, y, half + 10, half - 1, color, a * 0.7);
      }
      strips.end();
    }
    const end = paths.at(lane, u1, this.point);
    const half = 11.5 * (0.5 + 0.5 * clamp(u1)) * size;
    strips.begin();
    strips.point(end.x - side.x * half, end.y - side.y * half, 5, 1.1, color, strength * smooth(clamp(u1 * 5)));
    strips.point(end.x + side.x * half, end.y + side.y * half, 5, 1.1, color, strength * smooth(clamp(u1 * 5)));
    strips.end();
  }

  // One line between two points: the note, and a small ring where it ends.
  trailThread(strips, points, lane, u0, u1, holding, color, alpha) {
    const { paths } = this;
    const side = paths.across(lane, this.way);
    const shiver = holding && !this.reduced ? 2.2 * this.unit : 0;
    strips.begin();
    for (let i = 0; i <= 24; i += 1) {
      const t = i / 24;
      const u = mix(u1, u0, t);
      const p = paths.at(lane, u, this.point);
      const s = shiver * Math.sin(Math.PI * t) * Math.sin(t * 19 - this.time * 40);
      strips.point(p.x + side.x * s, p.y + side.y * s, 7, holding ? 1.5 : 1.15, color, alpha * (holding ? 1 : 0.82) * smooth(clamp(u * 5)));
    }
    strips.end();
    const end = paths.at(lane, u1, this.point);
    points.add(3, end.x, end.y, 17 * (0.6 + 0.4 * clamp(u1)) * (0.4 + 0.6 * this.unit), color, alpha * smooth(clamp(u1 * 5)), 1);
  }

  // Many strands moving together, gathered at both ends.
  trailSilk(strips, lane, u0, u1, holding, color, alpha) {
    const { paths } = this;
    const side = paths.across(lane, this.way);
    const size = 0.3 + 0.7 * this.unit;
    const clock = this.reduced ? 0 : this.time * (holding ? 6 : 1.6);
    const long = (u0 - u1) * paths.length;
    for (let strand = 0; strand < 5; strand += 1) {
      strips.begin();
      for (let i = 0; i <= HOLD_STEPS; i += 1) {
        const t = i / HOLD_STEPS;
        const u = mix(u1, u0, t);
        const p = paths.at(lane, u, this.point);
        const full = Math.sin(Math.PI * t) ** 0.6 * size * (0.5 + 0.5 * clamp(u));
        const s = full * ((strand - 2) * 3.4 + 5.5 * Math.sin(t * long * 0.035 - clock + strand * 1.35));
        strips.point(p.x + side.x * s, p.y + side.y * s, 4.5, strand === 2 ? 0.8 : 0.45, color, alpha * (holding ? 0.72 : 0.5) * smooth(clamp(u * 5)));
      }
      strips.end();
    }
  }

  // The thread through the upcoming notes: the shape of the tune before it is played.
  drawLinks(songTime, strips, alpha, combo) {
    const { links, approach, paths } = this;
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
        const p = paths.at(paths.between(link.from, link.to, bend), u, this.point);
        strips.point(p.x, p.y, 5, 0.5 + 0.35 * clamp(u), blendInto(this.shade, a, b, bend), strength * link.weight * hold * smooth(clamp(u * 4)));
      }
      strips.end();
    }
  }

  drawKeys() {
    const { board, pad, look } = this;
    const bob = this.mode === 'menu' && !this.reduced ? 1 : 0;
    this.float = mix(this.float ?? 0, bob, 0.05);
    const bend = clamp(this.morph.value);
    for (let i = 0; i < 4; i += 1) {
      const k = this.keys[i];
      const s = k.size.value;
      const out = this.keyList[i];
      // A key gives a little under the finger: never more than three in a hundred.
      const give = k.jelly.value * 0.02;
      out.x = k.x.value;
      out.y = k.y.value + this.float * 4 * Math.sin(this.time * 0.9 + i * 0.9);
      out.w = mix(board.width, pad.width, bend) * s * (1 + clamp(0.016 * k.press.value + give, -0.03, 0.03));
      out.h = mix(board.height, pad.height, bend) * s * (1 - clamp(0.028 * k.press.value + give, -0.03, 0.03));
      out.radius = mix(Math.min(26, board.height * 0.27), pad.radius, bend) * s;
      out.depth = mix(board.depth, pad.depth, bend) * s;
      out.press = k.press.value;
      out.light = clamp(k.light.value + k.flash * 0.95, 0, 1.25);
      out.alpha = clamp(k.alpha.value);
      out.label = this.labels ? i : -1;
      out.scale = s * this.keyScale;
      out.focus = this.focusKey === i ? 1 : 0;
      out.downX = bend < 0.001 && Math.abs(k.turn.value - UPRIGHT) < 0.001 ? 0 : Math.cos(k.turn.value);
      out.downY = bend < 0.001 && Math.abs(k.turn.value - UPRIGHT) < 0.001 ? 1 : Math.sin(k.turn.value);
      out.curve = bend < 0.001 ? 0 : bend / pad.around;
      out.sign = 0.42 * (1 - bend);
      out.touchX = k.touchX;
      out.touchY = k.touchY;
      out.age = k.age;
    }
    const mirror = this.mirror;
    mirror.texture = this.backdrop.source?.texture ?? null;
    mirror.gain = look.brightness * clamp(look.intensity) * (1 - this.grade.dim * 0.7) * (1 - this.grade.hush * 0.38);
    const t = this.reduced ? 0 : this.time;
    mirror.time = t;
    // One slow lamp lights every material.
    const x = Math.sin(t * 0.17) * 0.55 - 0.15;
    const size = Math.sqrt(x * x + 0.72 * 0.72 + 0.62 * 0.62);
    mirror.lamp[0] = x / size;
    mirror.lamp[1] = -0.72 / size;
    mirror.lamp[2] = 0.62 / size;
    this.renderer.drawKeys(this.keyList, mirror);
  }
}

// A short phrase with every kind of note, played by itself over and over, for previews.
const PHRASE = [
  // time, lane, hold, glide, chord
  [0, 0], [0.5, 2], [1, 1, 0, 0, 1], [1, 3, 0, 0, 1], [1.75, 0, 1.1], [2.25, 2], [2.75, 3],
  [3.5, 0, 0, 1], [3.75, 1, 0, 1], [4, 2, 0, 1], [4.25, 3, 0, 1], [5, 0, 0, 0, 2], [5, 2, 0, 0, 2], [5.6, 3, 0.9], [6.2, 1], [6.75, 2],
];
const PHRASE_LENGTH = 7.5;

class Demo {
  constructor(stage) {
    this.stage = stage;
    this.level = 'normal';
    this.mode = { layout: 'lanes' };
    this.notes = PHRASE.map(([time, lane, duration = 0, glide = 0, chord = 0], index) => ({ index, time, lane, duration, glide, chord, tones: [0], partner: -1 }));
    for (const a of this.notes) if (a.chord) a.partner = this.notes.find((b) => b !== a && b.chord === a.chord).index;
    this.song = {
      duration: PHRASE_LENGTH,
      melody: [{ midi: 64 }],
      pulses: Array.from({ length: 15 }, (_, i) => [i * 0.5, 55, i % 2 ? 52 : 82]),
    };
    this.state = new Uint8Array(this.notes.length);
    this.judge = { isWaiting: (i) => this.state[i] === 0, isHolding: (i) => this.state[i] === 1 };
    this.score = { combo: 0 };
    this.began = null;
  }

  update(now) {
    const { stage, state } = this;
    this.began ??= now + 1400;
    let time = (now - this.began) / 1000;
    // A screen left in the background comes back at the start of the phrase, not mid-air.
    if (time > PHRASE_LENGTH + 0.4) {
      this.began = now + 900;
      time = -0.9;
      state.fill(0);
      this.score.combo = 0;
      stage.rewind(this);
    }
    for (const note of this.notes) {
      const i = note.index;
      const end = note.time + Math.max(note.duration, 0.09);
      if (state[i] === 0 && time >= note.time) {
        state[i] = 1;
        this.score.combo += 1;
        stage.pressKey(note.lane);
        stage.judged({ type: 'hit', index: i, note, delta: 0, grade: i % 5 === 3 ? 'great' : 'perfect' });
      }
      if (state[i] === 1 && time >= end) {
        state[i] = 2;
        stage.releaseKey(note.lane);
        if (note.duration) stage.judged({ type: 'holdEnd', index: i, note, held: 1, clean: true });
      }
    }
    return time;
  }
}
