import { HASH, HEAD, NOISE as SMOOTH } from './glsl.js';

const NOISE = HASH + SMOOTH;

// Midnight ground with two slow fields of light. Rendered small, then dithered up.
export const SKY = `
uniform float energy;
uniform vec2 focus;
void main() {
  vec2 p = vec2(uv.x * size.x, (1.0 - uv.y) * size.y) / size.y;
  float aspect = size.x / size.y;
  vec3 low = vec3(0.050, 0.075, 0.118);
  vec3 high = vec3(0.078, 0.112, 0.172);
  vec3 c = mix(high, low, smoothstep(0.0, 1.05, p.y + 0.10 * (uv.x - 0.5)));
  float drift = noise(p * 1.35 + vec2(time * 0.021, -time * 0.013));
  float shroud = noise(p * 2.1 + vec2(-time * 0.017, time * 0.011) + drift * 1.4);
  vec2 f = focus / size.y;
  float halo = exp(-dot(p - f, p - f) * 2.6);
  float left = exp(-pow(length((p - vec2(aspect * 0.18, 0.12)) * vec2(0.8, 1.2)), 2.0) * 2.4);
  c += tintA * halo * (0.050 + 0.055 * energy) * (0.65 + 0.7 * shroud);
  c += tintB * left * (0.040 + 0.035 * energy) * (0.5 + drift);
  c += mix(tintA, tintB, drift) * smoothstep(0.45, 0.95, shroud) * (0.012 + 0.022 * energy);
  c *= 1.0 - 0.34 * smoothstep(0.55, 1.25, length((uv - 0.5) * vec2(1.15, 1.0)) * 1.6);
  color = vec4(c + (hash(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) / 160.0, 1);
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

// Points of light. kind: 0 glow, 2 ripple, 3 target, 5 spark
export const POINT_VERT = `${HEAD}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 place;
layout(location = 2) in vec4 tint;
layout(location = 3) in vec2 extra;
uniform vec2 size;
out vec2 q;
out vec4 vTint;
out float vExtra;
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
}`;

export const POINT_FRAG = `${HEAD}
in vec2 q;
in vec4 vTint;
in float vExtra;
flat in int kind;
flat in float reach;
out vec4 color;
uniform float pixel;
float ring(float d, float r, float w) {
  float e = max(pixel, 0.5);
  return 1.0 - smoothstep(w - e, w + e, abs(d - r));
}
void main() {
  float d = length(q);
  float n = d / reach;
  if (n > 1.0) discard;
  float fall = 1.0 - n;
  vec3 c = vec3(0);
  float e = max(pixel, 0.5);
  if (kind == 0) {
    c = vTint.rgb * fall * fall * fall;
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
  color = vec4(c * vTint.a, 0);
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
