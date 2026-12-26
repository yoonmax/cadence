import { clamp, mix, smooth } from '../motion/spring.js';
import { Kit } from './kit.js';
import original from './env/original.js';

const LOADERS = import.meta.glob(['./env/*.js', '!./env/original.js']);
const CROSSING = 1.4;

// Everything between an environment's raw picture and the screen: ripples from played notes,
// bloom, grading, and a veil that keeps the lanes readable whatever is going on behind them.
const FINISH = `
uniform sampler2D image, other, bloomA;
uniform float fade, glow, gain, strength, hush, veiled, shade, plain;
uniform vec3 ground;
vec3 look(sampler2D from, vec2 at) { return texture(from, at).rgb; }
void main() {
  vec2 at = uv;
  vec2 px = vec2(uv.x, 1.0 - uv.y) * size;
  if (plain < 0.5 && calm < 0.5) {
    for (int i = 0; i < 8; i++) {
      vec4 h = hits[i];
      if (h.z > 1.6) continue;
      vec2 d = px - h.xy;
      float r = length(d) + 1e-3;
      float front = 40.0 + h.z * 420.0;
      float ring = exp(-pow((r - front) / (26.0 + 60.0 * h.z), 2.0)) * h.w * pow(1.0 - h.z / 1.6, 2.0);
      at += vec2(d.x, -d.y) / r * ring * 7.0 / size;
    }
  }
  vec3 c = look(image, at);
  if (fade < 1.0) c = mix(look(other, at), c, fade);
  if (glow > 0.0) c += texture(bloomA, at).rgb * glow;
  c = mix(ground, c * gain, strength);
  if (plain < 1.0) {
    vec3 raw = c;
    // On a narrow screen the lanes reach both edges, so some of the place has to show through.
    float v = veil(px) * veiled * (1.0 - 0.26 * smoothstep(0.6, 0.95, field.z / size.x));
    c *= 1.0 - shade * mix(0.62, 1.0, v);
    // A soft ceiling behind the lanes: bright shapes keep their form but never outshine a note.
    float ceiling = 4.0 * pow(0.08, v);
    float l = luma(c);
    c *= ceiling / (ceiling + max(l - ceiling * 0.35, 0.0));
    // Warm light dimmed on its own turns to mud, so everything leans toward the night's blue.
    c *= mix(vec3(1), vec3(0.78, 0.85, 1.38), v * 0.85);
    c *= 1.0 - 0.22 * smoothstep(0.55, 1.2, length((uv - 0.5) * vec2(1.15, 1.0)) * 1.6);
    c = mix(c, raw, plain);
  }
  c *= (1.0 - max(shade - 0.25, 0.0) * plain) * mix(1.0, 0.62, hush);
  color = vec4(max(c, 0.0) + (hash(gl_FragCoord.xy + fract(time) * 47.0) - 0.5) / 255.0, 1);
}`;

const BRIGHT = `
uniform sampler2D image, other;
uniform float bloomOld, bloomNow;
vec3 bright(vec3 c) { return c * smoothstep(0.32, 0.95, luma(c)); }
void main() {
  vec3 c = bright(texture(image, uv).rgb) * bloomNow;
  if (bloomOld > 0.0) c += bright(texture(other, uv).rgb) * bloomOld;
  color = vec4(c, 1);
}`;

const BLUR = `
uniform sampler2D image;
uniform vec2 step_;
void main() {
  vec3 c = texture(image, uv).rgb * 0.227;
  c += (texture(image, uv + step_ * 1.385).rgb + texture(image, uv - step_ * 1.385).rgb) * 0.316;
  c += (texture(image, uv + step_ * 3.231).rgb + texture(image, uv - step_ * 3.231).rgb) * 0.0703;
  color = vec4(c, 1);
}`;

const GROUND = [0.063, 0.098, 0.145];

export class Backdrop {
  constructor(renderer) {
    this.renderer = renderer;
    this.modules = new Map([['original', original]]);
    this.broken = new Set();
    this.now = null;      // { module, kit, env, target }
    this.next = null;
    this.fade = 1;
    this.wanted = null;
    this.detail = 2;
    this.scale = 1;       // lowered by Quality when frames run long
    this.every = 1;       // draw the environment every n frames; 0 keeps a still picture
    this.tick = 0;
    this.waited = 0;
    this.held = null;     // the moment a still picture shows
    this.build();
  }

  get gl() {
    return this.renderer.gl;
  }

  get id() {
    return this.now?.module.id ?? null;
  }

  // Loading or still compiling.
  get busy() {
    return Boolean(this.next) || this.fade < 1 || (this.wanted !== null && this.wanted !== this.id);
  }

  build() {
    this.kit = new Kit(this.gl, this.renderer.empty, 2);
    this.finish = this.kit.pass(FINISH);
    this.bright = this.kit.pass(BRIGHT);
    this.blur = this.kit.pass(BLUR);
    this.glowA = this.kit.target(2, 2);
    this.glowB = this.kit.target(2, 2);
  }

  // After a lost context every GPU object is gone; start again from the same choice.
  restore() {
    const id = this.wanted ?? this.id;
    this.now = null;
    this.next = null;
    this.old = null;
    this.fade = 1;
    this.build();
    this.resize();
    this.wanted = null;
    return this.set(id, true);
  }

  // Asks for an environment. It arrives once its code is loaded and its shaders are compiled.
  async set(id, instant = false) {
    if (this.broken.has(id)) id = 'original';
    if (id === this.wanted) return;
    this.wanted = id;
    let module = this.modules.get(id);
    if (!module) {
      const load = LOADERS[`./env/${id}.js`];
      try {
        if (!load) throw new Error('unknown');
        module = (await load()).default;
      } catch (error) {
        // Offline before this one was ever fetched: keep what is on screen.
        console.info(`${id} is not available`, error.message);
        if (this.wanted !== id) return;
        this.wanted = this.id;
        if (!this.wanted) await this.set('original', true);
        return;
      }
      this.modules.set(id, module);
    }
    if (this.wanted !== id) return;
    this.release(this.next);
    this.next = null;
    if (this.now?.module === module && this.now.detail === this.detail) return;
    this.next = this.make(module, instant || !this.now);
  }

  // A driver that refuses one shader loses that environment, never the picture.
  give(id, error) {
    console.info(`${id} cannot be drawn here`, error.message);
    this.broken.add(id);
    this.release(this.next);
    this.next = null;
    this.wanted = this.id;
    if (!this.now && id !== 'original') this.set('original', true);
  }

  make(module, instant) {
    const kit = new Kit(this.gl, this.renderer.empty, this.detail);
    try {
      const env = module.create(kit);
      const entry = { module, kit, env, instant, detail: this.detail, target: kit.target(2, 2), drawn: false };
      this.fit(entry);
      return entry;
    } catch (error) {
      kit.dispose();
      this.give(module.id, error);
      return null;
    }
  }

  fit(entry) {
    if (!entry) return;
    const { width, height } = this.renderer;
    const s = entry.module.scale[entry.detail] * this.scale;
    entry.target.resize(width * s, height * s);
    entry.env.resize?.(entry.target.width, entry.target.height);
    entry.drawn = false;
  }

  release(entry) {
    if (!entry) return;
    entry.env.dispose?.();
    entry.kit.dispose();
  }

  // Quality changes rebuild the environment at its new level of detail, behind a crossfade.
  tune(detail, scale, every) {
    this.every = every;
    const resized = scale !== this.scale;
    this.scale = scale;
    if (detail !== this.detail) {
      this.detail = detail;
      const module = this.modules.get(this.wanted) ?? this.now?.module;
      if (module) {
        this.release(this.next);
        this.next = this.make(module, false);
      }
    } else if (resized) this.resize();
  }

  resize() {
    this.fit(this.now);
    this.fit(this.next);
    this.fit(this.old);
    const { width, height } = this.renderer;
    this.glowA.resize(width / 6, height / 6);
    this.glowB.resize(width / 6, height / 6);
  }

  advance(dt) {
    let ready = false;
    try {
      ready = Boolean(this.next) && this.next.kit.ready && this.fade >= 1;
    } catch (error) {
      this.give(this.next.module.id, error);
    }
    if (ready) {
      this.old = this.now;
      this.now = this.next;
      this.next = null;
      this.fade = this.now.instant || !this.old ? 1 : 0;
      if (this.fade >= 1) this.drop();
    }
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / CROSSING);
      if (this.fade >= 1) this.drop();
    }
  }

  drop() {
    this.release(this.old);
    this.old = null;
  }

  // The current environment's picture, for keys that bend or reflect it.
  get source() {
    return this.now?.target ?? null;
  }

  // grade: { intensity, brightness, dim, hush, ripples }
  draw(scene, grade) {
    const { gl, renderer } = this;
    this.advance(scene.dt);
    if (!this.now) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(...GROUND, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return false;
    }
    this.tick += 1;
    const { dt, time, flow } = scene;
    if (this.every === 0) {
      this.held ??= { time, flow: flow + 30 };
      scene.time = this.held.time;
      scene.flow = this.held.flow;
    } else this.held = null;
    // Skipped frames still count for anything that moves by steps.
    this.waited += dt;
    const due = this.every > 0 && this.tick % this.every === 0;
    scene.dt = Math.min(this.waited, 0.1);
    for (const entry of [this.old, this.now]) {
      if (!entry) continue;
      if (entry.drawn && !due) continue;
      entry.target.bind();
      scene.presence = 1;
      gl.disable(gl.BLEND);
      entry.env.draw(scene);
      entry.drawn = true;
    }
    if (due) this.waited = 0;
    scene.dt = dt;
    const cross = smooth(this.fade);
    const plainNow = this.now.module.plain ? 1 : 0;
    const plain = this.old ? mix(this.old.module.plain ? 1 : 0, plainNow, cross) : plainNow;
    const bloomNow = (this.now.module.bloom ?? 0) * cross;
    const bloomOld = this.old ? (this.old.module.bloom ?? 0) * (1 - cross) : 0;
    const bloom = this.detail > 0 && bloomNow + bloomOld > 0;
    gl.disable(gl.BLEND);
    if (bloom) {
      this.glowA.bind();
      this.bright.draw(scene, { image: this.now.target, other: this.old?.target ?? this.now.target, bloomOld, bloomNow });
      for (let i = 0; i < 2; i += 1) {
        const reach = 1 + i * 1.6;
        this.glowB.bind();
        this.blur.draw(scene, { image: this.glowA, step_: [reach / this.glowA.width, 0] });
        this.glowA.bind();
        this.blur.draw(scene, { image: this.glowB, step_: [0, reach / this.glowA.height] });
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, renderer.canvas.width, renderer.canvas.height);
    this.finish.draw(scene, {
      image: this.now.target,
      other: this.old?.target ?? this.now.target,
      bloomA: this.glowA,
      fade: cross,
      glow: bloom ? grade.brightness : 0,
      gain: grade.brightness,
      strength: clamp(grade.intensity),
      hush: grade.hush,
      veiled: scene.field.w > 0 ? 1 : 0,
      shade: grade.dim,
      plain,
      ground: GROUND,
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const clear = 1 - grade.hush * 0.38;
    for (const [entry, weight] of [[this.old, 1 - this.fade], [this.now, this.fade]]) {
      if (!entry?.env.sharp || weight < 0.01) continue;
      scene.presence = smooth(weight) * clear * clamp(grade.intensity) * (1 - grade.dim * 0.7);
      entry.env.sharp(scene);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    scene.presence = 1;
    scene.time = time;
    scene.flow = flow;
    return true;
  }
}
