import { HEAD, LIBRARY } from '../glsl.js';

// Deep water, looking up and ahead. The surface is a real plane overhead, seen in perspective,
// with the net of light that waves focus on it; shafts fall from it and thin out into dark; and
// living light drifts on a current that neither gathers nor scatters it.

const DEEP = `
uniform float swell;

float sq(float x) { return x * x; }

// Cells whose walls wander: the walls are where the waves focus the light.
float walls(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float first = 8.0, second = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 at = vec2(float(x), float(y));
      vec2 r = hash2(i + at);
      vec2 d = at + 0.5 + 0.42 * sin(t * (0.6 + 0.5 * r.yx) + 6.2831 * r) - f;
      float dist = dot(d, d);
      if (dist < first) { second = first; first = dist; }
      else if (dist < second) second = dist;
    }
  }
  return sqrt(second) - sqrt(first);
}

float net(vec2 s, float blurred) {
  float t = flow * 0.42;
  vec2 bend = vec2(noise(s * 1.3 + vec2(t * 0.21, 0.0)), noise(s * 1.3 + vec2(4.0, -t * 0.17))) - 0.5;
  vec2 bend2 = vec2(noise(s * 3.1 - vec2(t * 0.33, 1.0)), noise(s * 3.1 + vec2(9.0, t * 0.27))) - 0.5;
  vec2 p = s * 2.1 + bend * 1.5 + bend2 * 0.45;
  float a = walls(p, t);
  float line = pow(1.0 - smoothstep(0.0, 0.34 + blurred, a), 2.2);
#if DETAIL > 0
  float b = walls(spin(0.9) * p * 1.53 + 7.0, t * 1.21 + 3.0);
  line = line * 0.78 + pow(1.0 - smoothstep(0.0, 0.26 + blurred, b), 2.0) * 0.42;
  line += line * pow(1.0 - smoothstep(0.0, 0.3, b), 2.0) * 0.9;
#endif
  // Waves focus harder in some places than others.
  line *= 0.35 + 1.3 * noise(s * 0.75 + vec2(t * 0.11, 3.0));
  return mix(line, 0.16, clamp(blurred * 1.7, 0.0, 1.0));
}

float shafts(vec2 p, vec2 sun, float t) {
  vec2 d = p - sun;
  float a = atan(d.x, -d.y);
  float sway = noise(vec2(a * 2.0, t * 0.7)) * 0.10;
  float wide = noise(vec2(a * 9.0 + sway * 4.0 + t * 0.35, 2.0));
  float thin = noise(vec2(a * 27.0 - t * 0.62 + sway * 9.0, 9.0));
  float hair = noise(vec2(a * 63.0 + t * 0.9, 17.0));
  float ray = smoothstep(0.40, 0.90, wide * 0.68 + thin * 0.32) + 0.34 * smoothstep(0.55, 0.95, thin * 0.7 + hair * 0.3);
  // Each shaft carries its own slow unevenness down with it.
  ray *= 0.72 + 0.56 * noise(vec2(a * 6.0, length(d) * 3.4 - t * 1.3));
  return ray;
}

float ridge(float x, float seed) {
  return noise(vec2(x * 2.3 + seed, seed)) * 0.6 + noise(vec2(x * 6.1, seed + 3.0)) * 0.28 + noise(vec2(x * 17.0, seed + 8.0)) * 0.12;
}

// How far the current pushes a strand at height y.
float leaning(float y, float tall, float seed) {
  float h = clamp((y + 0.56) / tall, 0.0, 1.0);
  float t = flow * 0.28;
  return (0.050 * sin(h * 3.4 - t * 1.6 + seed) + 0.020 * sin(h * 8.0 - t * 2.7 + seed * 2.0)) * h + 0.07 * (noise(vec2(t * 0.3, seed)) - 0.5) * h * h;
}

// A stand of weed rooted below the frame: a stem with long pointed blades, turn and turn about.
float weed(vec2 p, float root, float tall, float seed, float soft) {
  float top = tall - 0.56;
  if (abs(p.x - root) > 0.16 || p.y > top + 0.06) return 0.0;
  float stem = abs(p.x - root - leaning(p.y, tall, seed)) - 0.0028 * (1.0 - 0.7 * (p.y + 0.56) / tall);
  float best = p.y < top ? stem : 1.0;
  float gap = 0.036;
  float at = floor((p.y + 0.56) / gap);
  for (int k = 0; k < 3; k++) {
    float n = at - float(k);
    float y = n * gap - 0.56;
    if (y > top || n < 0.0) continue;
    float side = mod(n, 2.0) * 2.0 - 1.0;
    float grown = 0.65 + 0.5 * hash1(n + seed * 7.0);
    grown *= smoothstep(top + 0.02, top - 0.12, y) * 0.75 + 0.25;
    vec2 from = vec2(root + leaning(y, tall, seed), y);
    float stir = 0.22 * sin(flow * 0.45 + n * 1.3 + seed);
    vec2 reachOf = vec2(side * 0.036 + 0.012 * stir, 0.058 + 0.014 * side * stir) * grown;
    vec2 q = p - from;
    float h = clamp(dot(q, reachOf) / dot(reachOf, reachOf), 0.0, 1.0);
    // Blades curl a little as they go.
    vec2 curve = vec2(side * 0.010 * sin(h * 3.14159), 0.0) * grown;
    best = min(best, length(q - reachOf * h - curve) - 0.0085 * grown * sin(3.14159 * (0.08 + 0.92 * h)));
  }
  return 1.0 - smoothstep(-soft * 0.5, soft * 0.5, best);
}

void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  // The whole view wavers gently, as anything does seen through moving water.
  float t = flow * 0.19;
  p += (vec2(noise(p * 3.2 + vec2(t, -t * 0.6)), noise(p * 3.2 + vec2(5.0 - t * 0.5, t))) - 0.5) * 0.014;

  float ringLight = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 2.6) continue;
    vec2 d = p - seen(h.xy);
    float r = length(d) + 1e-4;
    // A ripple in moving water wobbles and breaks up; a clean circle would read as a button.
    vec2 way = d / r;
    float wobble = noise(way * 1.7 + flow * 0.5 + float(i)) - 0.5 + 0.5 * (noise(way * 4.3 - flow * 0.3 + h.z) - 0.5);
    float front = (0.025 + 0.27 * h.z - 0.035 * h.z * h.z) * (1.0 + 0.22 * wobble);
    float wave = (r - front) * (r > front ? 190.0 : 62.0) / (1.0 + h.z * 1.2);
    float body = exp(-wave * wave) * h.w * exp(-h.z * 2.0) * smoothstep(0.0, 0.12, h.z);
    ringLight += body * smoothstep(0.22, 0.85, noise(way * 2.2 + h.z * 1.4 + float(i) * 3.0)) * 1.3;
    // The pressure front bends what lies behind it.
    float bend = (r - front) * 36.0 / (1.0 + h.z);
    p -= d / r * bend * exp(-bend * bend) * h.w * exp(-h.z * 1.5) * smoothstep(0.0, 0.12, h.z) * 0.014;
  }

  // The light takes the song's colour; the body of the water leans back toward the sea.
  vec3 glass = saturation(mix(tintA, vec3(0.30, 0.80, 0.92), 0.22), 1.6);
  vec3 sea = saturation(mix(tintA, vec3(0.07, 0.48, 0.74), 0.76), 1.45);
  vec3 other = saturation(tintB, 1.5);
  vec3 abyss = vec3(0.004, 0.011, 0.022) + other * other * 0.012;
  vec3 body = sea * sea * vec3(0.13, 0.25, 0.36) + other * 0.022;

  float depth = smoothstep(0.52, -0.42, p.y);
  vec3 c = mix(body, abyss, pow(depth, 0.72));
  vec2 sun = vec2(-0.22 * aspect, 0.86);

  // The surface, a plane above the eye running away to a horizon lost in the water.
  float horizon = 0.02;
  float above = p.y - horizon;
  if (above > 0.015) {
    float far = 0.82 / (above + 0.05);
    vec2 s = vec2(p.x * far, far);
    // Waves tilt the plane, so what is seen through it shifts.
    s += (vec2(noise(s * 0.9 + t), noise(s * 0.9 - t + 8.0)) - 0.5) * (0.36 + 0.06 * swell);
    float foot = max(far * far / (0.82 * size.y * 0.5), far / (size.y * 0.5));
    float light = net(s, clamp(foot * 2.4, 0.0, 0.75));
    float seenThrough = smoothstep(0.02, 0.42, above);
    vec2 toSun = (p - vec2(-0.22 * aspect, 0.56)) * vec2(1.0, 1.55);
    float window = exp(-dot(toSun, toSun) * 4.6 / clamp(aspect, 0.7, 1.7));
    // The patch of sky overhead, broken by the chop.
    float chop = noise(s * 3.4 + vec2(t * 2.0, -t)) * 0.6 + noise(s * 7.0 - t * 2.4) * 0.4;
    float broken = window * smoothstep(0.30, 0.78, chop * 0.7 + window * 0.45);
    vec3 top = mix(glass, accent, 0.35);
    c += glass * light * seenThrough * (0.075 + 0.62 * window + 0.05 * level) * (1.0 + 0.5 * drop * (1.0 - calm));
    c += top * broken * 0.52 * (1.0 + 0.12 * intensity);
    c += glass * window * 0.10;
  }
  c += sea * sea * 0.09 * exp(-sq((p.y - horizon - 0.05) * 4.2));

  float fall = smoothstep(-0.48, 0.55, p.y);
  float near = shafts(p, sun, flow * 0.085);
  float back = shafts(p + vec2(0.31, 0.0), sun + vec2(0.55 * aspect, 0.25), flow * 0.048 + 7.0);
  float reachOf = exp(-length((p - sun) * vec2(0.85, 0.5)) * 1.15);
  c += mix(glass, accent, 0.12) * near * fall * sqrt(fall) * reachOf * (0.38 + 0.10 * mid + 0.10 * combo + 0.14 * drop * (1.0 - calm));
  c += mix(sea, other, 0.5) * back * fall * reachOf * 0.14;

  // Far reef, then a nearer one, each sinking into the murk.
  float base = -0.5;
  float farRock = base + 0.03 + 0.19 * pow(ridge(p.x, 4.0), 2.0) + 0.025 * noise(vec2(p.x * 38.0, 5.0)) * noise(vec2(p.x * 9.0, 2.0)) + 0.10 * smoothstep(0.10, 0.55, abs(p.x / aspect - 0.03));
  float edge = 2.5 / size.y;
  // Its crest catches what little light reaches down; below, it is lost in shadow.
  vec3 murk = mix(abyss * 0.8, mix(abyss, body, 0.34), exp(-max(farRock - p.y, 0.0) * 16.0));
  murk *= 0.80 + 0.40 * noise(vec2(p.x * 11.0, p.y * 26.0));
  c = mix(c, murk, smoothstep(farRock + edge * 3.0, farRock - edge * 3.0, p.y) * 0.88);
  float stands = 0.0;
  stands = max(stands, weed(p, -0.425 * aspect, 0.56, 1.3, edge));
  stands = max(stands, weed(p, -0.365 * aspect, 0.34, 4.1, edge));
  stands = max(stands, weed(p, -0.482 * aspect, 0.74, 2.2, edge));
  stands = max(stands, weed(p, 0.450 * aspect, 0.46, 5.6, edge));
  stands = max(stands, weed(p, 0.490 * aspect, 0.66, 0.4, edge));
  stands = max(stands, weed(p, 0.392 * aspect, 0.28, 3.3, edge));
  c = mix(c, abyss * 0.35, stands * 0.94);
  float nearRock = base - 0.015 + 0.24 * pow(ridge(p.x * 0.8 + 3.1, 12.0), 2.0) * smoothstep(0.08, 0.5, abs(p.x / aspect)) + 0.075 * smoothstep(0.2, 0.55, abs(p.x / aspect));
  float onRock = smoothstep(nearRock + edge, nearRock - edge, p.y);
  c = mix(c, abyss * 0.45, onRock);
  // A faint light along the crest of the near rock.
  c += glass * glass * 0.05 * onRock * exp(-max(nearRock - p.y, 0.0) * 110.0);

  c += mix(glass, accent, 0.4) * ringLight * 0.26;
  // In play the light overhead steps back beside the lanes, over a wide margin, so that the
  // engine's shade behind them has no edge to show. A phone is all lanes and needs none of this.
  if (field.z > 1.0) {
    float phone = smoothstep(0.6, 0.95, field.z / size.x);
    float column = 1.0 - smoothstep(0.28, 1.0, abs(uv.x * size.x - field.x - field.z * 0.5) / field.z);
    c *= 1.0 - 0.42 * column * (1.0 - phone) * smoothstep(0.06, 0.4, luma(c));
    // What is dimmed stays the colour of the sea, or it reads as a grey pane.
    c = mix(c, luma(c) * sea / max(luma(sea), 0.2), 0.55 * column * (1.0 - phone));
    c *= 1.0 + 0.12 * phone;
  }
  color = vec4(c / (1.0 + c * 0.45), 1);
}`;

const lightVert = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 place;   // x and y in view space, depth 0 far to 1 near, a seed
layout(location = 1) in vec2 drift;   // velocity, view units for each unit of flow
uniform float glow;
out vec2 q;
out vec3 vColor;
flat out float vSoft;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float aspect = size.x / size.y;
  float z = place.z, seed = place.w;
  vec2 p = place.xy;
  float struck = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 3.0) continue;
    vec2 d = p - seen(h.xy);
    float r = length(d) + 1e-4;
    float lit = exp(-(r - 0.04 - h.z * 0.2) * (r - 0.04 - h.z * 0.2) * 49.0) * h.w * exp(-h.z * 0.9) * smoothstep(0.0, 0.2, h.z);
    struck += lit;
    p += d / r * lit * 0.022 * (0.4 + z);
  }
  // Most are specks; the few nearest are out of focus and large.
  float soft = smoothstep(0.86, 0.98, z);
  float radius = mix(0.65 + 1.7 * z * z, 4.0 + 12.0 * fract(seed * 7.7), soft);
  float pulse = 0.62 + 0.38 * sin(flow * (0.35 + 0.9 * fract(seed * 3.1)) + seed * 40.0);
  float bright = (0.16 + 0.60 * pow(fract(seed * 5.3), 2.0)) * (0.4 + 0.75 * z) * pulse;
  bright *= 1.0 + 2.6 * struck + 0.45 * glow;
  bright = mix(bright, 0.035 + 0.035 * pulse + 0.10 * struck, soft);
  float edge = smoothstep(0.60, 0.50, abs(p.x / aspect)) * smoothstep(0.60, 0.50, abs(p.y));
  vec2 px = vec2(p.x * size.y + size.x * 0.5, size.y * 0.5 - p.y * size.y);
  bright *= edge * (1.0 - 0.7 * veil(px));
  vec3 living = mix(saturation(mix(tintA, vec3(0.35, 1.0, 0.92), 0.5), 1.35), saturation(tintB, 1.4), smoothstep(0.62, 0.8, fract(seed * 1.7)));
  vColor = mix(living, accent, clamp(struck * 0.6, 0.0, 1.0)) * bright;
  vSoft = soft;
  // Drawn out a little along the current.
  float speed = length(drift);
  vec2 along = speed > 1e-4 ? drift / speed : vec2(1, 0);
  float stretch = 1.0 + min(speed * 26.0, 2.4) * (1.0 - soft) * (1.0 - calm);
  float extent = radius * 2.6;
  q = corner * 2.6;
  vec2 offset = along * corner.x * extent * stretch + vec2(-along.y, along.x) * corner.y * extent;
  vec2 at = p + offset / size.y;
  gl_Position = vec4(at.x * 2.0 / aspect, at.y * 2.0, 0, 1);
}`;

const lightFrag = `${HEAD}
in vec2 q;
in vec3 vColor;
flat in float vSoft;
uniform float presence;
out vec4 color;
void main() {
  float r2 = dot(q, q);
  float speck = exp(-r2 * 1.8) + 0.16 * exp(-r2 * 0.45);
  float disc = smoothstep(2.4, 1.2, r2 * 0.9) * (0.7 + 0.3 * smoothstep(0.3, 1.7, r2));
  float a = mix(speck, disc, vSoft) * smoothstep(6.76, 4.0, r2);
  color = vec4(vColor * a * presence, 0);
}`;

const MOTES = 1700;
const STRIDE = 6;

export default {
  id: 'undercurrent',
  scale: [0.4, 0.6, 0.8],
  bloom: 0.36,
  create(kit) {
    const { gl } = kit;
    const deep = kit.pass(DEEP);
    const lights = kit.program(lightVert, lightFrag);
    const data = new Float32Array(MOTES * STRIDE);
    let seed = 911;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    // Born in loose shoals, so that the current has something to draw out into threads.
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < MOTES; i += 1) {
      if (i % 26 === 0) {
        cx = random() - 0.5;
        cy = random() - 0.5;
      }
      const loose = random() < 0.35;
      data[i * STRIDE] = loose ? random() - 0.5 : cx + (random() - 0.5) * 0.2;
      data[i * STRIDE + 1] = loose ? random() - 0.5 : cy + (random() - 0.5) * 0.12;
      data[i * STRIDE + 2] = random() ** 1.4;
      data[i * STRIDE + 3] = random();
    }
    let spread = false;
    const motes = kit.mesh(data, STRIDE, [[0, 4, 0], [1, 2, 4]], { instanced: true, dynamic: true });
    let last = null;
    let glow = 0;
    let waves = 1;
    let live = MOTES;
    const more = { glow: 0, swell: 1 };

    // The current is the curl of a few slow waves, so it has no sources and no sinks.
    const carry = (flow, step, aspect) => {
      const t = flow * 0.11;
      const half = aspect * 0.6;
      for (let i = 0; i < live; i += 1) {
        const o = i * STRIDE;
        const x = data[o];
        const y = data[o + 1];
        const z = data[o + 2];
        const a = Math.cos(x * 4.3 + y * 2.1 + t * 1.3);
        const b = Math.cos(x * -2.7 + y * 6.2 - t * 1.7 + 2.0);
        const c = Math.cos(x * 9.1 + y * -7.3 + t * 2.3 + 4.0);
        const vx = 0.020 + (a * 2.1 * 0.0062 + b * 6.2 * 0.0026 - c * 7.3 * 0.0011);
        const vy = 0.004 - (a * 4.3 * 0.0062 - b * 2.7 * 0.0026 + c * 9.1 * 0.0011);
        const pace = 0.35 + 0.9 * z;
        data[o + 4] = vx * pace;
        data[o + 5] = vy * pace;
        let nx = x + vx * pace * step;
        let ny = y + vy * pace * step;
        if (nx > half) nx -= half * 2;
        else if (nx < -half) nx += half * 2;
        if (ny > 0.6) ny -= 1.2;
        else if (ny < -0.6) ny += 1.2;
        data[o] = nx;
        data[o + 1] = ny;
      }
    };

    return {
      draw(scene) {
        const aspect = scene.width / scene.height;
        if (!spread) {
          for (let i = 0; i < MOTES; i += 1) data[i * STRIDE] *= aspect * 1.2;
          spread = true;
        }
        const step = last === null ? 0 : Math.min(Math.max(scene.flow - last, 0), 0.25);
        last = scene.flow;
        live = Math.round(MOTES * Math.min(1, 0.55 * scene.density + 0.08));
        carry(scene.flow, step, aspect);
        glow += (scene.combo * 0.5 + scene.treble * 0.5 + scene.build * 0.4 - glow) * (1 - Math.exp(-scene.dt * 2));
        waves += (1 + scene.bass * 0.7 + scene.drop * 0.5 - waves) * (1 - Math.exp(-scene.dt * 1.4));
        more.glow = glow;
        more.swell = waves;
        deep.draw(scene, more);
      },
      sharp(scene) {
        motes.update(data, live * STRIDE);
        lights.use(scene, more);
        gl.bindVertexArray(motes.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, live);
        gl.bindVertexArray(null);
      },
      dispose() {},
    };
  },
};
