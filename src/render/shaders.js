const HEAD = `#version 300 es
precision highp float;
`;

const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
`;

export const FULL_VERT = `${HEAD}
const vec2 P[3] = vec2[3](vec2(-1, -1), vec2(3, -1), vec2(-1, 3));
out vec2 uv;
void main() {
  gl_Position = vec4(P[gl_VertexID], 0, 1);
  uv = P[gl_VertexID] * 0.5 + 0.5;
}`;

// Midnight ground with two slow fields of light. Rendered small, then dithered up.
export const SKY_FRAG = `${HEAD}${NOISE}
in vec2 uv;
out vec4 color;
uniform vec2 size;
uniform float time, energy, hush;
uniform vec3 tintA, tintB;
uniform vec2 focus;
void main() {
  vec2 p = vec2(uv.x * size.x, (1.0 - uv.y) * size.y) / size.y;
  float aspect = size.x / size.y;
  vec3 low = vec3(0.050, 0.075, 0.118);
  vec3 high = vec3(0.078, 0.112, 0.172);
  vec3 c = mix(high, low, smoothstep(0.0, 1.05, p.y + 0.10 * (uv.x - 0.5)));
  float drift = noise(p * 1.35 + vec2(time * 0.021, -time * 0.013));
  float veil = noise(p * 2.1 + vec2(-time * 0.017, time * 0.011) + drift * 1.4);
  vec2 f = focus / size.y;
  float halo = exp(-dot(p - f, p - f) * 2.6);
  float left = exp(-pow(length((p - vec2(aspect * 0.18, 0.12)) * vec2(0.8, 1.2)), 2.0) * 2.4);
  c += tintA * halo * (0.050 + 0.055 * energy) * (0.65 + 0.7 * veil);
  c += tintB * left * (0.040 + 0.035 * energy) * (0.5 + drift);
  c += mix(tintA, tintB, drift) * smoothstep(0.45, 0.95, veil) * (0.012 + 0.022 * energy);
  c *= 1.0 - 0.34 * smoothstep(0.55, 1.25, length((uv - 0.5) * vec2(1.15, 1.0)) * 1.6);
  c *= mix(1.0, 0.62, hush);
  color = vec4(c + (hash(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) / 160.0, 1);
}`;

export const COPY_FRAG = `${HEAD}${NOISE}
in vec2 uv;
out vec4 color;
uniform sampler2D image;
uniform float time;
void main() {
  color = vec4(texture(image, uv).rgb + (hash(gl_FragCoord.xy + fract(time) * 47.0) - 0.5) / 255.0, 1);
}`;

// Lines and ribbons: a strip that knows its distance from its own spine, in pixels.
export const STRIP_VERT = `${HEAD}
layout(location = 0) in vec2 pos;
layout(location = 1) in vec4 shape;
layout(location = 2) in vec4 tint;
uniform vec2 size;
out vec4 vShape;
out vec4 vTint;
void main() {
  gl_Position = vec4(pos.x / size.x * 2.0 - 1.0, 1.0 - pos.y / size.y * 2.0, 0, 1);
  vShape = shape;
  vTint = tint;
}`;

export const STRIP_FRAG = `${HEAD}
in vec4 vShape;
in vec4 vTint;
out vec4 color;
uniform float pixel;
void main() {
  float reach = vShape.y;
  float core = vShape.z;
  float d = abs(vShape.x) * reach;
  float edge = max(pixel, 0.55);
  float glow = pow(max(1.0 - d / reach, 0.0), 2.6);
  float line = 1.0 - smoothstep(core - edge, core + edge, d);
  float wall = 1.0 - smoothstep(0.5, 0.5 + edge * 1.4, abs(d - core));
  float tube = line * 0.34 + wall * 0.85;
  float body = mix(line, tube, vShape.w);
  vec3 c = vTint.rgb * (body + glow * 0.30) + vec3(1.0) * body * 0.22 * (1.0 - vShape.w);
  color = vec4(c * vTint.a, 0);
}`;

// Points of light. kind: 0 glow, 1 note, 2 ripple, 3 target, 4 glide note, 5 spark
export const POINT_VERT = `${HEAD}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 place;
layout(location = 2) in vec4 tint;
layout(location = 3) in vec2 extra;
uniform vec2 size;
out vec2 q;
out vec4 vTint;
out float vExtra;
flat out float mark;
flat out int kind;
flat out float reach;
void main() {
  vec2 p = place.xy + corner * place.z;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0, 1);
  q = corner * place.z;
  reach = place.z;
  kind = int(place.w + 0.5);
  vTint = tint;
  vExtra = extra.x;
  mark = extra.y;
}`;

export const POINT_FRAG = `${HEAD}
in vec2 q;
in vec4 vTint;
in float vExtra;
flat in float mark;
flat in int kind;
flat in float reach;
out vec4 color;
uniform float pixel;
uniform sampler2D letters;
float ring(float d, float r, float w) {
  float e = max(pixel, 0.5);
  return 1.0 - smoothstep(w - e, w + e, abs(d - r));
}
void main() {
  float d = length(q);
  float n = d / reach;
  // Sampled before any branch so the mip level stays continuous.
  vec2 g = q / (reach * 0.47);
  float ink = texture(letters, vec2((max(mark, 0.0) + clamp(g.x, -0.94, 0.94) * 0.5 + 0.5) / 4.0, clamp(g.y, -0.94, 0.94) * 0.5 + 0.5)).r;
  if (n > 1.0) discard;
  float cover = 0.0;
  float fall = 1.0 - n;
  vec3 c = vec3(0);
  float e = max(pixel, 0.5);
  if (kind == 0) {
    c = vTint.rgb * fall * fall * fall;
  } else if (kind == 1 || kind == 4) {
    // Tinted glass that hides whatever passes behind it, carrying the letter of its key.
    float r = reach * 0.32;
    float shape = kind == 1 ? d : (abs(q.x) + abs(q.y)) * 0.76;
    float glass = 1.0 - smoothstep(r - e, r + e, shape);
    float rim = 1.0 - smoothstep(1.1 - e, 1.1 + e, abs(shape - r + 1.1));
    float inside = clamp(shape / r, 0.0, 1.0);
    float lit = 0.50 + 0.18 * inside * inside - 0.16 * q.y / r;
    float dotted = 1.0 - smoothstep(r * 0.36 - e, r * 0.36 + e, shape);
    float sign = mark < -0.5 ? dotted : smoothstep(0.12, 0.72, ink) * glass;
    vec3 body = vTint.rgb * lit;
    body = mix(body, mix(vTint.rgb, vec3(1), 0.45), rim);
    body = mix(body, vec3(1), sign);
    c = body * glass + vTint.rgb * pow(fall, 3.2) * 0.36 * vExtra * (1.0 - glass);
    // A caught note is pure light, so it can fade without leaving a grey shape behind.
    cover = mark < -1.5 ? 0.0 : glass;
  } else if (kind == 2) {
    float r = reach - 7.0;
    float line = ring(d, r, vExtra);
    float inside = smoothstep(0.0, 1.0, d / r) * step(d, r);
    c = vTint.rgb * (line * 0.9 + exp(-abs(d - r) / 3.2) * 0.35 + pow(inside, 7.0) * 0.16);
  } else if (kind == 3) {
    float r = reach * 0.42;
    c = vTint.rgb * (ring(d, r, 0.7) * 0.85 + exp(-abs(d - r) / 4.0) * 0.12) + vec3(1.0) * (1.0 - smoothstep(1.2 - e, 1.2 + e, d)) * 0.5 * vExtra;
  } else {
    float center = 1.0 - smoothstep(reach * 0.22 - e, reach * 0.22 + e, d);
    c = vec3(1.0) * center * 0.8 + vTint.rgb * fall * fall * 0.7;
  }
  color = vec4(c * vTint.a, cover * vTint.a);
}`;

// A slab of frosted resin lit from within.
export const KEY_VERT = `${HEAD}
uniform vec2 size;
uniform vec4 frame;
uniform float spread;
out vec2 q;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 p = frame.xy + corner * (frame.zw + spread);
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0, 1);
  q = corner * (frame.zw + spread);
}`;

export const KEY_FRAG = `${HEAD}${NOISE}
in vec2 q;
out vec4 color;
uniform vec4 frame;
uniform float radius, depth, press, light, alpha, pixel, label, seed, focusRing, scale;
uniform vec3 tint;
uniform sampler2D letters;
float box(vec2 p, vec2 h, float r) {
  vec2 d = abs(p) - h + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
void main() {
  vec2 h = frame.zw;
  float e = max(pixel, 0.6);
  float sink = press * depth * 0.72;
  vec2 f = q - vec2(0, sink);
  float top = box(f, h, radius);
  float slab = box(q - vec2(0, (sink + depth) * 0.5), h + vec2(0, (depth - sink) * 0.5), radius);
  float glowing = 0.10 + light;

  // Ground: a contact shadow, and light passing through the slab onto the surface below.
  float under = box(q - vec2(0, depth + 5.0 * scale), h * vec2(0.97, 0.94), radius);
  float shadow = 0.62 * exp(-max(under, 0.0) / (13.0 * scale)) * smoothstep(-6.0, 10.0, q.y + h.y);
  float spill = exp(-max(slab, 0.0) / (26.0 * scale));
  vec3 rgb = tint * spill * (0.018 + 0.30 * light) * (0.6 + 0.4 * smoothstep(-h.y, h.y, q.y));
  float a = shadow;

  // Sampled before any branch so the mip level stays continuous across the letter's edge.
  vec2 g = (f - vec2(0, h.y * 0.42)) / (h.y * 0.46);
  float cell = step(max(abs(g.x), abs(g.y)), 0.94) * step(-0.5, label);
  float ink = texture(letters, vec2((label + g.x * 0.5 + 0.5) / 4.0, g.y * 0.5 + 0.5)).r * cell;

  float body = 1.0 - smoothstep(-e, e, slab);
  float face = 1.0 - smoothstep(-e, e, top);
  if (body > 0.0) {
    vec2 n = f / h;
    float grain = hash(floor(q * 1.6) + seed) - 0.5;
    float cloud = noise(q / (34.0 * scale) + seed * 7.0) - 0.5;
    vec3 milk = mix(vec3(0.190, 0.236, 0.330), tint * tint, 0.34);

    // Side wall: deeper, saturated, catching light toward its lower lip.
    float fallDown = clamp((q.y - sink - h.y + radius) / (depth + radius), 0.0, 1.0);
    vec3 side = milk * mix(0.62, 0.34, fallDown) + tint * glowing * mix(0.30, 0.56, fallDown) * (0.75 - 0.35 * n.x * n.x);
    side += tint * exp(slab / (2.2 * scale)) * (0.10 + 0.30 * light);

    // Top face: diffuse sky from above, scattered light from the core, bright thin edges.
    float inner = -top;
    float sky = 0.80 - 0.26 * n.y;
    vec3 surface = milk * sky * (1.0 + cloud * 0.10);
    float core = exp(-dot(n * vec2(0.92, 0.86) - vec2(0, 0.16), n * vec2(0.92, 0.86) - vec2(0, 0.16)) * 1.35);
    surface += tint * glowing * core * (0.56 + 0.12 * cloud);
    surface += vec3(1.0) * light * light * 0.20 * exp(-dot(n, n) * 2.4);
    surface += tint * exp(-inner / (10.0 * scale)) * (0.055 + 0.22 * light);
    surface -= 0.050 * exp(-pow((inner - 9.0 * scale) / (7.0 * scale), 2.0));
    float sheen = smoothstep(0.95, 0.0, abs(n.y + 0.62 + 0.10 * n.x)) * smoothstep(1.1, 0.2, abs(n.x + 0.12));
    surface += vec3(0.80, 0.88, 1.0) * sheen * 0.060;
    vec2 gradient = normalize(vec2(dFdx(top), -dFdy(top)) + 1e-5);
    float facing = 0.5 + 0.5 * dot(gradient, normalize(vec2(-0.35, -1.0)));
    float rim = exp(-pow((inner - 1.3 * scale) / (1.15 * scale), 2.0));
    surface += mix(tint, vec3(1), 0.55) * rim * (0.10 + 0.46 * facing * facing + 0.30 * light);
    surface += grain * 0.014;

    surface += mix(tint, vec3(1), 0.5) * ink * (0.40 + 0.30 * light);
    vec3 solid = mix(side, surface, face);
    float cover = body * 0.965;
    rgb = mix(rgb, solid, cover);
    a = mix(a, 1.0, cover);
  }
  float halo = abs(slab - 6.0 * scale);
  rgb += vec3(0.85, 0.92, 1.0) * focusRing * (1.0 - smoothstep(0.7, 0.7 + e, halo)) * 0.8;
  color = vec4(rgb * alpha, a * alpha);
}`;

// The portrait of a piece: its melody bent into a ring and drawn as many offset strands.
export const RING_VERT = `${HEAD}
layout(location = 0) in vec4 point;
layout(location = 1) in vec2 lit;
uniform vec2 size, center;
uniform float extent, turn, strands, full, reveal, time, swell, pixel, weight;
out float vSide;
out float vGlow;
out float vMix;
out float vReach;
void main() {
  float k = strands > 1.0 ? float(gl_InstanceID) / (strands - 1.0) * 2.0 - 1.0 : 1.0;
  float a = point.x;
  float amp = 0.27 * k * (1.0 + 0.10 * sin(time * 0.31 + k * 2.0));
  float wave = 0.020 * sin(a * 5.0 + time * 0.23 + k * 3.0);
  float r = 0.72 + amp * point.y + wave + swell * 0.03;
  float dr = amp * point.z + 0.100 * cos(a * 5.0 + time * 0.23 + k * 3.0);
  float t = a + turn + k * 0.10 - 1.5707963;
  vec2 radial = vec2(cos(t), sin(t));
  vec2 along = vec2(-radial.y, radial.x);
  vec2 n = normalize(radial * r - along * dr);
  float shown = smoothstep(reveal + 0.004, reveal - 0.004, a / 6.2831853);
  float bright = max(lit.x, full) * shown;
  vReach = 2.2 + 2.2 * weight;
  vec2 p = center + (radial * r) * extent + n * point.w * vReach;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0, 1);
  vSide = point.w;
  float lead = 1.0 - abs(k);
  vGlow = (0.12 + 0.62 * bright) * (0.42 + 0.58 * abs(k)) + lit.y * 1.1 * shown;
  vMix = clamp(0.5 + 0.34 * k + 0.62 * sin(a + 0.6 + time * 0.07), 0.0, 1.0);
}`;

export const RING_FRAG = `${HEAD}
in float vSide;
in float vGlow;
in float vMix;
in float vReach;
out vec4 color;
uniform float alpha, pixel, weight;
uniform vec3 tintA, tintB;
void main() {
  float d = abs(vSide) * vReach;
  float line = 1.0 - smoothstep(0.35 * weight, 0.35 * weight + max(pixel, 0.6) * 1.1, d);
  float glow = pow(max(1.0 - abs(vSide), 0.0), 3.0) * 0.22;
  // Strands cross many times, so the ink is deeper than the tint it should read as.
  vec3 c = mix(pow(tintA, vec3(2.1)), pow(tintB, vec3(2.1)), vMix);
  c += mix(tintA, tintB, vMix) * max(vGlow - 0.8, 0.0) * 0.8;
  color = vec4(min(c * (line + glow) * vGlow * alpha, 1.0), 0);
}`;
