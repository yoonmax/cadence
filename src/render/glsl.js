// Shared shader vocabulary. Everything here is written for this project.

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

export const FULL_VERT = `${HEAD}
const vec2 P[3] = vec2[3](vec2(-1, -1), vec2(3, -1), vec2(-1, 3));
out vec2 uv;
void main() {
  gl_Position = vec4(P[gl_VertexID], 0, 1);
  uv = P[gl_VertexID] * 0.5 + 0.5;
}`;

// Uniforms any pass may read. Unused ones cost nothing: the compiler drops them.
export const SCENE = `
#define TAU 6.28318530718
uniform float time, flow, level, bass, mid, treble, beat, onset, intensity, build, drop, act, progress, combo, hold, density, presence, calm;
uniform vec2 size;
uniform float ratio;
uniform vec4 field;
uniform vec3 tintA, tintB, accent;
uniform vec4 hits[8];
float sat(float x) { return clamp(x, 0.0, 1.0); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
mat2 spin(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
// Aspect-true coordinates: y runs -0.5 (bottom) to 0.5 (top), x is centred.
vec2 view(vec2 uv) { return (uv - 0.5) * vec2(size.x / size.y, 1.0); }
// Where a CSS pixel position lies in view() space.
vec2 seen(vec2 px) { return (vec2(px.x, size.y - px.y) - size * 0.5) / size.y; }
// 0 outside the playfield, 1 in its middle columns, feathered. p is in CSS pixels, y down.
float veil(vec2 px) {
  if (field.z < 1.0) return 0.0;
  float x = 1.0 - smoothstep(0.32, 1.15, abs(px.x - field.x - field.z * 0.5) / field.z);
  float y = smoothstep(field.y - 190.0, field.y + 190.0, px.y);
  return x * y;
}
`;

export const HASH = `
float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec2 hash2(vec2 p) {
  vec3 a = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.xx + a.yz) * a.zy);
}
float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
`;

export const NOISE = `
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), u.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), u.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
#ifndef OCTAVES
#define OCTAVES 5
#endif
// Each octave is turned so no grid shows through.
float fbm(vec2 p) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < OCTAVES; i++) { sum += amp * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; amp *= 0.5; }
  return sum;
}
float fbm3(vec3 p) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < OCTAVES; i++) { sum += amp * noise3(p); p = p.yzx * 2.03 + vec3(19.1, 7.7, 3.1); p.xy = mat2(0.8, 0.6, -0.6, 0.8) * p.xy; amp *= 0.5; }
  return sum;
}
// Divergence-free flow, for smoke and water.
vec2 curl(vec2 p) {
  const float e = 0.02;
  float a = noise(p + vec2(0, e)) - noise(p - vec2(0, e));
  float b = noise(p + vec2(e, 0)) - noise(p - vec2(e, 0));
  return vec2(a, -b) / (2.0 * e);
}
`;

export const SDF = `
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float sphere(vec3 p, float r) { return length(p) - r; }
float roundBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float torus(vec3 p, vec2 t) { vec2 q = vec2(length(p.xz) - t.x, p.y); return length(q) - t.y; }
`;

export const COLOR = `
vec3 saturation(vec3 c, float s) { return mix(vec3(luma(c)), c, s); }
// Filmic shoulder: bright areas roll off instead of clipping.
vec3 shoulder(vec3 c) { return c * (1.0 + c * 0.18) / (1.0 + c * 0.55); }
// Thin-film interference, d in units of half waves.
vec3 film(float d) { return 0.5 + 0.5 * cos(TAU * (d * vec3(1.0, 1.22, 1.48) + vec3(0.0, 0.33, 0.62))); }
`;

export const LIBRARY = SCENE + HASH + NOISE + SDF + COLOR;
