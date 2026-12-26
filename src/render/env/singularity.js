import { HEAD, LIBRARY } from '../glsl.js';

// Thousands of points holding one sculpture, letting go, and finding the next: a banded shell,
// a knot, a galaxy, a draped sheet, a strange attractor, a lattice. Where every point is at any
// moment follows from the drift time alone.

// Every form reads q = (along, strand, jitter, jitter). `along` is continuous, so the same
// functions draw both the cloud of points and the fine threads running through it.
const FORMS = `
uniform float stage, gather, burst, swell, spread, turn;
uniform vec2 centre;
uniform float radius;

vec3 shell(vec4 q) {
  float row = floor(q.y * 46.0);
  float lat = acos(1.0 - 2.0 * (row + 0.5) / 46.0) + (q.z - 0.5) * 0.022;
  float lon = q.x * TAU + row * 0.7;
  float r = 1.0 + 0.085 * sin(lat * 6.0 + sin(lon * 3.0) * 1.7) * sin(lat) + (q.w - 0.5) * 0.025;
  return r * vec3(sin(lat) * cos(lon), cos(lat), sin(lat) * sin(lon));
}

vec3 knotSpine(float t) {
  float w = 2.0 + cos(3.0 * t);
  return vec3(w * cos(2.0 * t), sin(3.0 * t) * 1.25, w * sin(2.0 * t)) * 0.4;
}
vec3 knot(vec4 q) {
  float t = q.x * TAU;
  vec3 c = knotSpine(t);
  vec3 ahead = normalize(knotSpine(t + 0.03) - c);
  vec3 side = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, ahead);
  float a = floor(q.y * 13.0) / 13.0 * TAU + t * 4.0 + (q.z - 0.5) * 0.11;
  return c + (side * cos(a) + up * sin(a)) * (0.21 + (q.w - 0.5) * 0.028);
}

vec3 galaxy(vec4 q) {
  float arm = floor(q.y * 4.0) / 4.0;
  float within = floor(fract(q.y * 4.0) * 9.0) / 9.0 - 0.45;
  float r = 0.05 + pow(q.x, 0.8) * 1.45;
  float a = arm * TAU + r * 3.3 + within * 0.62 + (q.z - 0.5) * 0.42 / (r + 0.45);
  float thick = (q.w - 0.5) * 0.3 * exp(-r * 1.6);
  return vec3(cos(a) * r, thick + 0.04 * sin(a * 2.0 + r * 5.0) * r, sin(a) * r);
}

vec3 sheet(vec4 q) {
  float row = floor(q.y * 54.0) / 53.0;
  float x = (q.x * 2.0 - 1.0) * 1.02;
  float z = (row * 2.0 - 1.0) * 0.72;
  float y = 0.3 * sin(x * 2.7 + z * 1.7) + 0.15 * cos(z * 4.1 - x * 1.4) + (q.z - 0.5) * 0.016;
  return vec3(x + 0.13 * sin(z * 3.1), y, z + 0.16 * sin(x * 2.2));
}

vec3 lattice(vec4 q) {
  float id = floor(q.y * 75.0);
  float axis = floor(id / 25.0);
  float u = (mod(id, 5.0) - 2.0) * 0.36, v = (floor(mod(id, 25.0) / 5.0) - 2.0) * 0.36;
  float along = (q.x * 2.0 - 1.0) * 0.72;
  vec3 p = axis < 0.5 ? vec3(along, u, v) : axis < 1.5 ? vec3(u, along, v) : vec3(u, v, along);
  return p + (vec3(q.z, q.w, fract(q.z * 7.0)) - 0.5) * 0.011;
}

vec3 form(int k, vec4 q, vec3 strange) {
  if (k == 0) return shell(q);
  if (k == 1) return knot(q);
  if (k == 2) return galaxy(q);
  if (k == 3) return sheet(q);
  if (k == 4) return strange;
  return lattice(q);
}

// A swirl with no sources or sinks, so wandering points never bunch up.
vec3 wander(vec3 p, float t) {
  return vec3(sin(p.z * 2.3 + t) + cos(p.y * 3.1 - t * 0.7),
              sin(p.x * 2.7 + t * 0.9) + cos(p.z * 1.9 + t * 1.1),
              sin(p.y * 2.1 - t * 1.2) + cos(p.x * 3.3 + t * 0.8));
}

// Where a point is now: which two forms, how far between, and how unsettled.
vec3 place(vec4 q, vec4 own, vec3 strange, out float loose) {
  float phase = flow / 13.0 + act * 0.55;
  int from = int(mod(floor(phase), 6.0));
  float t = fract(phase);
  float go = smoothstep(0.5, 1.0, t);
  vec3 a = form(from, q, strange);
  float m = 0.0;
  vec3 p = a;
  if (go > 0.0) {
    int to = int(mod(floor(phase) + 1.0, 6.0));
    vec3 b = form(to, q, strange);
    // The change sweeps from the foot of the form upward.
    float wait = 0.45 * sat(0.45 * own.x + 0.55 * (a.y * 0.55 + 0.5));
    m = smoothstep(wait, wait + 0.55, go);
    p = mix(a, b, m);
  }
  loose = sin(3.14159 * m);
  float t2 = flow * 0.23;
  p += wander(p * 0.9 + own.y * 0.6, t2) * (0.005 + 0.008 * own.z * own.z + loose * (0.08 + 0.13 * own.w * own.w) + burst * 0.045);
  // A build winds the cloud inward; the drop lets it out.
  float out_ = 1.0 - 0.3 * gather + 0.2 * burst + burst * 0.55 * own.w * own.w * own.w * own.w + 0.028 * swell;
  p *= out_;
  p.xz = spin(gather * 0.7 * (1.3 - length(p.xz)) * (calm > 0.5 ? 0.0 : 1.0)) * p.xz;
  return p;
}

// Turns a point toward the viewer. z is the distance from the eye.
vec3 seenFrom(vec3 p) {
  p.xz = spin(turn) * p.xz;
  float tilt = 0.44 + 0.14 * sin(flow * 0.047);
  p.yz = spin(tilt) * p.yz;
  p.xy = spin(-0.2 + 0.07 * sin(flow * 0.031 + 2.0)) * p.xy;
  float far = 4.0 - p.z;
  return vec3(centre + p.xy * radius * (4.0 / far), far);
}

vec3 hue(vec3 p, vec4 own) {
  float t = smoothstep(-0.7, 0.7, p.y * 0.75 + p.x * 0.5 + (own.z - 0.5) * 0.7);
  // Both tints pushed well apart: a deeper one below, a clearer one above.
  vec3 low = max(saturation(tintB, 2.7), 0.0) * vec3(1.02, 0.86, 1.04);
  vec3 high = max(saturation(tintA, 2.5), 0.0) * vec3(0.9, 1.02, 1.04);
  vec3 c = mix(low, high, t);
  c = mix(c, vec3(1.0, 0.9, 0.8), step(0.92, own.y) * 0.8);
  return c;
}
`;

const POINT_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 q;
layout(location = 1) in vec4 attractor;
uniform float pixels, halo;
out vec3 tone;
${FORMS}
void main() {
  vec4 own = fract(q.wzyx * vec4(7.31, 11.17, 13.73, 17.39) + q.yxwz * 3.0);
  float loose;
  vec3 p = place(q, own, attractor.xyz, loose);
  vec3 s = seenFrom(p);
  float aspect = size.x / size.y;
  float near = 4.0 / s.z;
  // Points off the plane of focus swell and thin out.
  float blur = abs(s.z - 3.6) * 1.15;
  float spark = step(0.975, own.x);
  float base = (1.45 + 1.15 * own.z * own.z + spark * 1.6) * near * min(max(size.y / 850.0, 0.8), 1.25);
  float wide = base + blur * blur * 2.1;
  float twinkle = 1.0 + spark * (0.5 + 0.9 * treble) * sin(flow * (1.5 + own.y * 2.0) + own.z * 60.0);
  float lit = 0.68 + 0.62 * own.w + spark * 1.0;
  lit *= twinkle * pow(base / wide, 1.25);
  lit *= mix(0.2, 1.15, smoothstep(5.3, 2.9, s.z));
  lit *= 1.0 - 0.3 * loose;
  lit *= 0.7 + 0.36 * intensity + 0.24 * level;
  // A small sculpture packs its points closer: each one gives a little less.
  lit *= mix(0.62, 1.0, smoothstep(0.15, 0.34, radius));

  // Played notes send a ring of brightness through the sculpture.
  vec2 px = vec2(s.x * size.y + size.x * 0.5, size.y * (0.5 - s.y));
  float ring = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 1.4 || calm > 0.5) continue;
    float d = (length(px - h.xy) - 60.0 - h.z * 760.0) / 55.0;
    ring += h.w * exp(-d * d) * (1.0 - h.z / 1.4) * smoothstep(0.0, 0.06, h.z);
  }
  tone = hue(p, own) * lit * (1.0 + 1.4 * min(ring, 1.0));
  tone *= (1.0 + 0.7 * stage) * (1.0 - 0.7 * veil(px) * stage);

  // The halo pass keeps only a few points and makes them large and faint.
  if (halo > 0.5) {
    bool keep = own.x > 0.9;
    wide = keep ? wide * 5.0 : 0.0;
    tone *= keep ? 0.17 : 0.0;
  }
  gl_PointSize = max(wide * pixels, 1.0);
  tone *= min(wide * pixels, 1.0) * presence;
  gl_Position = vec4(s.x * 2.0 / aspect, s.y * 2.0, 0, 1);
}`;

const POINT_FRAG = `${HEAD}
in vec3 tone;
out vec4 color;
uniform float halo, weight;
void main() {
  vec2 o = gl_PointCoord * 2.0 - 1.0;
  float r = dot(o, o);
  if (r >= 1.0) discard;
  float a = halo > 0.5 ? (1.0 - r) * (1.0 - r) : smoothstep(1.0, 0.16, r);
  color = vec4(tone * a * weight, 0);
}`;

const THREAD_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 q;
layout(location = 1) in vec4 attractor;
out vec3 tone;
${FORMS}
void main() {
  vec4 own = vec4(fract(q.y * 7.31), fract(q.y * 11.17), 0.35, 0.3);
  float loose;
  vec3 p = place(q, own, attractor.xyz, loose);
  vec3 s = seenFrom(p);
  vec2 px = vec2(s.x * size.y + size.x * 0.5, size.y * (0.5 - s.y));
  // A thread of light runs along each line.
  float run = fract(q.x * 1.0 - flow * (0.05 + 0.04 * own.x) + own.y);
  float pulse = pow(run, 6.0);
  float ends = smoothstep(0.0, 0.08, q.x) * smoothstep(1.0, 0.92, q.x);
  float lit = (0.06 + 0.3 * pulse * (0.5 + 0.8 * combo + 0.6 * hold)) * ends;
  lit *= mix(0.25, 1.0, smoothstep(5.2, 3.0, s.z)) * (1.0 - 0.85 * loose);
  tone = hue(p, own) * lit * presence * (1.0 - 0.6 * veil(px) * stage);
  gl_Position = vec4(s.x * 2.0 * size.y / size.x, s.y * 2.0, 0, 1);
}`;

const THREAD_FRAG = `${HEAD}
in vec3 tone;
out vec4 color;
void main() { color = vec4(tone, 0); }`;

const SPACE = `
uniform vec2 centre;
uniform float radius, stage, burst, gather;
void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  vec3 c = mix(vec3(0.024, 0.036, 0.066), vec3(0.046, 0.066, 0.115), smoothstep(0.5, -0.5, p.y) * 0.4 + uv.y * 0.6);
  c += tintB * 0.008;
  vec2 d = (p - centre) / radius;
  float r = length(d);
  // Light the sculpture gives off into the dust around it.
  float held = 1.0 - 0.45 * stage;
  float near = exp(-r * r * 0.55);
  vec2 q = d * 1.25;
  q = spin(flow * 0.022) * q;
  float dust = fbm(q * 1.5 + vec2(fbm(q + flow * 0.015), fbm(q + 5.0 - flow * 0.012)) * 1.3);
  vec3 glowTone = mix(tintB, tintA, smoothstep(-0.8, 0.8, d.x * 0.6 + d.y));
  c += max(saturation(glowTone, 1.8), 0.0) * near * (0.042 + 0.16 * smoothstep(0.35, 0.85, dust)) * held * (0.8 + 0.3 * intensity + 0.35 * burst + 0.3 * gather);
  c += tintA * exp(-r * r * (7.0 + 12.0 * gather)) * (0.03 + 0.08 * gather) * held;
  // A second, colder cloud far off, so the dark has depth.
  vec2 off = p - vec2(-aspect * 0.34, -0.2);
  c += tintA * exp(-dot(off, off) * 7.0) * smoothstep(0.3, 0.9, dust) * 0.035;
  off = p - vec2(aspect * 0.36, 0.3);
  c += tintB * exp(-dot(off, off) * 9.0) * smoothstep(0.25, 0.9, noise(p * 4.0 + 9.0)) * 0.035;

  // A few very far stars.
  vec2 g = p * 26.0;
  vec2 cell = floor(g);
  vec2 roll = hash2(cell + 11.0);
  if (roll.x > 0.82) {
    vec2 at = cell + 0.2 + 0.6 * hash2(cell);
    float dist = length(g - at) / 26.0 * size.y;
    c += mix(tintA, vec3(1.0), 0.5) * smoothstep(1.6, 0.2, dist) * (0.04 + 0.2 * roll.y * roll.y) * (0.7 + 0.3 * sin(flow * 0.3 + roll.y * 40.0));
  }
  c *= 1.0 - 0.3 * smoothstep(0.45, 1.1, length(p * vec2(1.0 / aspect, 1.0)) * 1.6);
  color = vec4(c, 1);
}`;

const POINTS = 20000;
const STRANDS = 46;
const STEPS = 110;

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The Aizawa attractor, walked once and kept: a sphere-like weave pierced by its own axis.
function attractor(length) {
  const path = new Float32Array(length * 3);
  let x = 0.1;
  let y = 0;
  let z = 0;
  const h = 0.0075;
  for (let i = -600; i < length * 2; i += 1) {
    const dx = (z - 0.7) * x - 3.5 * y;
    const dy = 3.5 * x + (z - 0.7) * y;
    const dz = 0.6 + 0.95 * z - (z * z * z) / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x * x * x;
    x += dx * h;
    y += dy * h;
    z += dz * h;
    if (i >= 0 && i % 2 === 0) {
      path[(i / 2) * 3] = x * 0.82;
      path[(i / 2) * 3 + 1] = (z - 0.62) * 0.9;
      path[(i / 2) * 3 + 2] = y * 0.82;
    }
  }
  return path;
}

export default {
  id: 'singularity',
  scale: [0.4, 0.5, 0.6],
  bloom: 0.45,
  create(kit) {
    const { gl } = kit;
    const detail = kit.detail;
    const space = kit.pass(SPACE);
    const point = kit.program(POINT_VERT, POINT_FRAG);
    const thread = kit.program(THREAD_VERT, THREAD_FRAG);

    const rnd = random(1618);
    const path = attractor(24000);
    const cloud = new Float32Array(POINTS * 8);
    for (let i = 0; i < POINTS; i += 1) {
      const o = i * 8;
      for (let j = 0; j < 4; j += 1) cloud[o + j] = rnd();
      const k = Math.floor(rnd() * 24000) * 3;
      for (let j = 0; j < 3; j += 1) cloud[o + 4 + j] = path[k + j] + (rnd() - 0.5) * 0.018;
    }
    const points = kit.mesh(cloud, 8, [[0, 4, 0], [1, 4, 4]]);

    const lines = new Float32Array(STRANDS * STEPS * 2 * 8);
    let o = 0;
    for (let s = 0; s < STRANDS; s += 1) {
      const strand = (s + 0.5) / STRANDS;
      const start = Math.floor(rnd() * 23000);
      for (let i = 0; i < STEPS; i += 1) {
        for (const v of [i, i + 1]) {
          const along = v / STEPS;
          const k = (start + Math.round(along * 420)) * 3;
          lines.set([along, strand, 0.5, 0.5, path[k], path[k + 1], path[k + 2], 0], o);
          o += 8;
        }
      }
    }
    const threads = kit.mesh(lines, 8, [[0, 4, 0], [1, 4, 4]]);
    const strands = [18, 30, STRANDS][detail];

    const smooth = { gather: 0, burst: 0, swell: 0, stage: null };
    const sent = { stage: 0, gather: 0, burst: 0, swell: 0, turn: 0, centre: [0, 0], radius: 0.36, pixels: 1, halo: 0, weight: 1 };
    let target = 1;

    function count(scene) {
      const most = [8000, 12500, 18000][detail];
      return Math.min(POINTS, Math.max(8000, Math.round(most * (0.7 + 0.3 * Math.min(scene.density, 1.5)))));
    }

    function cloudPass(scene, halo, pixels, weight) {
      sent.halo = halo;
      sent.pixels = pixels;
      sent.weight = weight;
      point.use(scene, sent);
      gl.bindVertexArray(points.vao);
      gl.drawArrays(gl.POINTS, 0, count(scene));
    }

    return {
      resize(w, h) {
        target = h;
      },

      draw(scene) {
        const dt = scene.dt || 0;
        const ease = 1 - Math.exp(-dt * 2.6);
        smooth.gather += (scene.build - smooth.gather) * ease;
        smooth.burst += ((scene.calm ? 0 : scene.drop) - smooth.burst) * ease;
        smooth.swell += ((scene.calm ? 0 : scene.bass) - smooth.swell) * (1 - Math.exp(-dt * 7));
        const playing = scene.field.w > 0 ? 1 : 0;
        smooth.stage = smooth.stage === null ? playing : smooth.stage + (playing - smooth.stage) * (1 - Math.exp(-dt * 1.8));
        const aspect = scene.width / scene.height;
        const stage = smooth.stage;
        sent.stage = stage;
        sent.gather = smooth.gather;
        sent.burst = smooth.burst;
        sent.swell = smooth.swell;
        sent.turn = scene.flow * 0.085;
        // At rest the sculpture sits whole; in play it grows so its body passes around the lanes.
        sent.radius = Math.min(0.365, aspect * 0.36) * (1 - stage) + Math.min(0.35, aspect * 0.46) * stage;
        sent.centre[1] = 0.015 + 0.035 * stage;

        space.draw(scene, sent);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        const px = target / scene.height;
        cloudPass(scene, 1, px, 1);
        cloudPass(scene, 0, px * 1.5, 0.16);
        gl.disable(gl.BLEND);
      },

      sharp(scene) {
        gl.blendFunc(gl.ONE, gl.ONE);
        thread.use(scene, sent);
        gl.bindVertexArray(threads.vao);
        gl.drawArrays(gl.LINES, 0, strands * STEPS * 2);
        cloudPass(scene, 0, scene.ratio, 0.92);
      },
    };
  },
};
